# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

ForkStack is a personal recipe app: a FastAPI backend running as a single AWS Lambda (behind API Gateway), a React (Vite) frontend, and AWS CDK (Python) as the infrastructure-as-code layer. Auth is **Clerk**. Features span recipes (CRUD, URL import, PDF export, tags), meal planning, and shopping-list generation.

## Repository layout

- `src/` — FastAPI backend (the Lambda deployment package). This is a self-rooted Python package: modules import each other as top-level (`from services import ...`, `from api import app`), so **the backend runs with `src/` as the working directory / import root**, not the repo root.
- `infrastructure/` — CDK stack definitions (`app_stack.py` = backend, `frontend_stack.py` = frontend hosting).
- `app.py` + `cdk.json` — CDK app entrypoint (`python3 app.py`).
- `web/` — React 19 + Vite frontend (TypeScript, Tailwind, Clerk for auth). Pages in `web/src/pages/`, the typed fetch layer in `web/src/lib/api.ts`. `/` is the **public** marketing landing page (`LandingPage.tsx`, Clerk modal sign-in). Also public: `/privacy`, `/discover` (all public recipes), `/r/:id` and `/r/:id/cook` (one public recipe) and `/sample` (a recipe bundled in `web/src/sample/recipe.ts`). Everything else sits behind `RequireAuth`. Clerk's `signInUrl`/`path`/`fallbackRedirectUrl` are origin-relative, so they're all prefixed with `import.meta.env.BASE_URL` (`appUrl` in `web/src/lib/paths.ts`). The deployed site is served from CloudFront at `/`, so the prefix is empty there; it matters for a plain `npm run build`, whose base is `/ForkStack/`, where a bare `/sign-in` would leave the app.

## Commands

### Backend (run from `src/`)
```bash
cd src
python -m pytest                       # run all tests
python -m pytest tests/unit/test_recipies.py            # single file
python -m pytest tests/unit/test_recipies.py::TestRecipeAPI::test_create_recipe   # single test
```
Tests mock the DynamoDB tables (`@patch("services.<name>.table")`). Auth is bypassed in tests: `conftest.py` overrides `get_current_user` to read the `sub` from an unverified token, and `tests/helpers.auth(sub)` builds the header — so tests never contact Clerk.

Backend dependencies for the Lambda runtime live in `src/requirements.txt`; `requirements.txt` (repo root) is for the CDK toolchain + dev/test.

### Frontend (run from `web/`)
```bash
npm install
npm run dev              # Vite dev server on http://localhost:5173
npm run build:cloudfront # the deployed build: base / -> dist-cloudfront/ (FrontendStack serves it)
npm run build           # base /ForkStack/ -> dist/; not deployed, CI no longer uses it
```
`web/.env` (gitignored) holds a real Clerk config for running against Clerk. Deploy and CI builds get `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_BASE` from GitHub repo variables of the same names (public values; no `.env` file is committed, so the pipeline's secrets check stays clean). A Clerk build requires the publishable key; mock auth (below) does not.

### Running the whole app locally
```bash
./dev-local.sh              # mock AWS + API on :8000, seeded with 12 recipes
./dev-local.sh --no-seed    # same, empty database
cd web && npm run dev       # frontend on :5173
```
No Docker, AWS account or Clerk instance is needed. `dev-local.sh` starts a moto server (mock DynamoDB and S3) on :5001 and serves the API from `src/local_app.py` with mock auth, so you are always the fixed user `user_local_dev`. `local_app` is never imported by the Lambda (`api.handler` is the entrypoint), so mock auth cannot ship. `seed_local.py` refuses any non-localhost endpoint. The moto database is in memory: stopping the script wipes it.

The frontend only uses mock auth when `web/.env.local` (gitignored) sets `VITE_AUTH_MODE=mock`, plus `VITE_MOCK_USER_ID` and `VITE_API_BASE=http://localhost:8000`. `web/.env.example` shows the three keys; copy it to `web/.env.local` and uncomment them. Without that file the dev server uses real Clerk from `web/.env`. This is a build-time flag (`web/src/lib/auth.tsx`), and `deploy.yml` deliberately leaves it unset. Mock mode is signed in, so `/` redirects to `/recipes`. To view the landing page or a public page signed out, set `localStorage["forkstack.mockSignedOut"] = "1"` and reload; a mock Sign in or Start free button clears it (`e2e/signed-out.spec.ts` shows the setup).

The script sets every table env var explicitly because the service defaults disagree (`recipe_service` defaults to `RecipesTable`, the others to singular names), and gives boto3 fake credentials and a localhost endpoint. **Running bare `uvicorn` without that environment reads and writes the real AWS tables.** Use `./dev-local.sh`.

### Infrastructure (run from repo root)
```bash
cdk ls             # AppStack, FrontendStack
cdk synth
cdk deploy AppStack
cdk deploy FrontendStack                        # needs web/dist-cloudfront built first
cdk diff                                        # all cdk commands need -c alarm_email=... or ALARM_EMAIL set
```

## Architecture

### Backend request flow
`api.py` builds the FastAPI app and mounts one router per domain under a prefix: `/recipes`, `/users`, `/tags`, `/meal-plan`, `/shopping-list`, `/feedback` (in-app bug/feature reports, filed as GitHub issues using a token from SSM Parameter Store). `Mangum(app)` (exported as `handler`) adapts it to Lambda; API Gateway is a catch-all proxy (`proxy=True`), so all routing happens inside FastAPI.

Each service module (`src/services/*.py`) owns its own `boto3` DynamoDB table handle, read from an env var with a local-dev default (e.g. `os.environ.get("RECIPE_TABLE", "RecipeTable")`). These env vars are injected by `app_stack.py`. There is no ORM — items are plain dicts written with `put_item`.

### Auth (Clerk)
Auth is **Clerk**. The frontend uses Clerk for sign-in/up; the backend verifies Clerk's session JWT. `dependencies.get_current_user` fetches Clerk's public keys from its JWKS endpoint (`CLERK_ISSUER/.well-known/jwks.json`, cached), validates the RS256 signature + issuer + expiry + `azp`, and returns the Clerk user id (`sub`) — that id is the `owner_id`/`user_id` on all app data. **No shared secret**: verification uses public keys only (the Clerk *secret* key is not needed and not stored). Config: `CLERK_ISSUER`, `CLERK_AUTHORIZED_PARTIES` (env). Ownership is still enforced per-route by comparing `owner_id` to the caller. There is no UserTable, no password handling, and no `/users/login`|register|change-password — Clerk owns all of that; the only `/users` route is `DELETE /me`, which cascades app-data deletion. **Public recipes.** A recipe with `is_shareable` true (Public in the app) is readable by anyone. `/public` (`public_service.py`) is the one route group without sign-in: `GET /public/recipes` lists every public recipe (a filtered scan, cached for a minute in the Lambda) and `GET /public/recipes/{id}` reads one; neither returns the owner. Signed in, `GET /recipes/{id}` also opens others' public recipes, read-only, with `owner_id` left out. `POST`/`DELETE /recipes/{id}/save` add or remove another user's public recipe from the caller's list: `SavedRecipeTable` `(user_id, recipe_id)` holds a pointer only, so the owner's edits show and the saved recipe drops out of `GET /recipes` once the owner makes it private or deletes it. `POST /recipes/{id}/copy` makes the caller's own private copy (photo copied via `photos.copy_for`) and removes the saved pointer; the app does this when someone edits a saved recipe. The shopping list reads the caller's own recipes and public ones.

### Meal plan & shopping list (the non-obvious domain logic)
- **Meal plan** (`meal_plan_service.py`) and **shopping list** storage: one item per user per week in `MealPlanWeekTable` / `ShoppingListWeekTable`, keyed `(user_id, week)` with `week` the Monday's `YYYY-MM-DD`; all access goes through `utils/weeks.py`. Every write bumps `version`; a client that sends the version it last read gets 409 if the week changed since (two tabs). Weeks expire a year after they start (TTL `expires_at`). The old one-item-per-user `MealPlanTable`/`ShoppingListTable` stay in the stack, without Lambda access, until `scripts/migrate_per_week.py` has been run and checked.
- **Shopping list** (`shopping_list_service.py`): `/generate` walks the meal plan for a week, pulls each referenced recipe's ingredients, **scales quantities by servings**, and **aggregates** by canonical `(name, unit)`. It preserves prior per-item `checked`/`removed` state and any user-added `custom` items across regeneration. Ingredient normalization lives in `utils/ingredients.py` (canonical name/unit), `utils/quantity.py` (parse/format quantities & servings), and `utils/categories.py` (grocery-aisle categorization, applied server-side on every save).

### Recipe photos
Recipes may carry a user-uploaded photo. DynamoDB stores only `image_key` (the S3 object key); the bucket is private, and `recipe_service._with_photo` mints a short-lived presigned GET as `image_url` on every read — so `image_url` is response-only and must never be written back. Uploads go **browser → S3 directly** via a presigned POST from `POST /recipes/photo-upload` (`utils/photos.py`), keeping image bytes out of the Lambda and out of API Gateway's payload cap; the POST policy enforces content type and a 5 MB ceiling, and `web/src/lib/photoUpload.ts` downscales to 1200px JPEG first. **`image_key` is client-supplied, so `_accepted_key` → `photos.owns_key` verifies it is a key this user could actually have been minted** — the owner prefix *and* the exact uuid4 filename shape. A prefix test alone is insufficient: `recipes/<me>/../<victim>/x.jpg` satisfies it, and although S3 keys are opaque, the presigned URL is an HTTP path that clients may normalise before sending. Don't relax this to a `startswith`; `test_minted_keys_pass_the_ownership_check` pins the generator and validator together. `imageForTags` in `web/src/lib/imageHelper.ts` is now only the fallback; components call `recipeImage(recipe)`.

### Recipe URL import
`utils/parser.py` (`recipe_scraper`) fetches an external page and parses it (`recipe-scrapers` + BeautifulSoup fallback). Because it makes an outbound HTTP request, the Lambda timeout is raised to 29s (aligned to the API Gateway integration cap) — keep this in mind when touching import code. PDF export is `utils/pdf.py` (reportlab), returned as base64 from `/recipes/{id}/pdf`.

## CDK stacks

- **AppStack** — (the old IngredientTable was removed from the stack; being `RETAIN`, the table itself is left in AWS until deleted by hand) needs the alarm address at synth: `-c alarm_email=...` or `ALARM_EMAIL` (a repo variable in `deploy.yml`). DynamoDB tables (Recipe, RecipeTag, MealPlanWeek, ShoppingListWeek, SavedRecipe, plus the old MealPlan/ShoppingList kept until migration — no UserTable; identity is in Clerk), a private S3 bucket for recipe photos, the `PythonFunction` Lambda built from `src/` (index `api.py`, handler `handler`, Python 3.12), and a proxy `LambdaRestApi` with stage throttling. Every table and the photo bucket are `RETAIN` (explicit in code; CDK also defaults tables to it). Table env vars, `RECIPE_PHOTO_BUCKET`, `CLERK_ISSUER`/`CLERK_AUTHORIZED_PARTIES`, and `ALLOWED_ORIGINS` (CORS) are set here. No Secrets Manager (JWKS verification needs no secret).
- **Every table must be `PAY_PER_REQUEST`.** CDK's default is PROVISIONED 5 RCU + 5 WCU *per table*, which bills 24/7 whether or not anything reads or writes. Five tables at that default sit exactly on the always-free 25+25 ceiling, so adding a sixth silently starts charging for the whole account (this cost ~$5.80 in July 2026). On-demand costs nothing at idle.
- **FrontendStack** — S3 + CloudFront hosting for the site (the only frontend host; GitHub Pages is not used), deployed by `deploy.yml` from `web/dist-cloudfront` (Vite base `/`), with 403/404 → `/index.html` SPA fallback and a security-headers policy (CSP is Report-Only, allows Clerk's Frontend API).

## Frontend deployment

The site is served from CloudFront (`FrontendStack`: S3 + CloudFront, Vite base `/`), at `https://ds0s04vkdxys7.cloudfront.net` until there is a domain. GitHub Pages is no longer used. `deploy.yml` (on push to `main`) runs tests, deploys `AppStack` with `cdk deploy`, then builds `web/` with `npm run build:cloudfront` and deploys `FrontendStack`, which uploads `web/dist-cloudfront` to S3 and invalidates CloudFront (`/*`). The frontend job `needs: backend`, so a failed backend leaves the frontend untouched. CloudFront serves `index.html` for unknown paths (403/404 fallback), so deep links survive a refresh. The API base URL comes from `VITE_API_BASE` (the `VITE_API_BASE` repo variable for deploys; `web/src/lib/api.ts` falls back to the deployed API Gateway) — update it there when the API endpoint changes. Clerk **dev** instances work on any origin (localhost + CloudFront) with no origin config; a Clerk **production** instance needs a custom domain.

## Shipping a change

**`main` is production.** A push to it runs `.github/workflows/deploy.yml`, which
deploys `AppStack` and then the frontend from the same commit. Never push
directly to `main` — go through a PR so CI runs *before* the merge, not after.

1. **Branch** from an up-to-date `main`:
   `git checkout main && git pull && git checkout -b <type>/<short-name>`
   Types in use: `feat/`, `fix/`, `chore/`, `release/` (a `release/` branch
   collects a batch of related fixes behind one PR).
2. **Commit** as you go. Run `python -m pytest` from `src/` and
   `npm run typecheck` from `web/` before pushing; run `npm run test:e2e` when
   the change touches the UI.
3. **Push the branch and open a PR** (`gh pr create`). `ci.yml` runs backend
   tests, frontend typecheck + production build, and the Playwright suite on
   every PR. A branch push never deploys anything.
4. **Merge** (squash preferred) → `deploy.yml` ships backend and frontend
   together. Watch it: `gh run watch $(gh run list --workflow Deploy --limit 1 --json databaseId --jq '.[0].databaseId')`.

The deploy is gated on tests, and the frontend job `needs: backend`, so a
failure leaves production untouched rather than half-updated. That gate is the
only thing standing between a red build and a broken production — treat a
failing pipeline as a stop, not a retry.

## Security invariants (don't regress)

- `api.py` runs with `debug=False` and docs/OpenAPI disabled — don't re-enable in committed code (it leaks internals).
- Auth is Clerk (RS256/JWKS verification in `get_current_user`) — don't reintroduce homegrown passwords/JWTs. Password policy, login enumeration, and token-revocation concerns are Clerk's now.
- `utils/parser._fetch_html` is SSRF-hardened: it validates every hop, **pins the connection to the validated IP** (DNS-rebind protection), and caps the body/content-type. Don't refactor it back to a plain `requests.get(url)`.

## Gotchas

- Because service modules bind their table handle at import time, tests patch the module-level `table` object, not `boto3`.
- A user's recipes are read with a query on RecipeTable's `OwnerIndex` GSI (`recipe_service.owned_by`, `utils/db.query_all`). Other scans go through `utils/db.scan_all` (follows `LastEvaluatedKey`); a raw `table.scan().get("Items")` would silently truncate past 1 MB, so use the helper. Local and test tables are created from `utils/db.table_definition`, which must match `app_stack.py`.
- All frontend API calls go through `web/src/lib/api.ts`, which attaches the Clerk session token (`window.Clerk.session.getToken()`) to every request. Response shapes are the interfaces in `web/src/lib/types.ts`.
- `src/scripts/` holds one-off tooling, not part of the request path: `seed_local.py` (local data), and `recipe_tags_backfill.py`.
