---
name: code-map
description: Map of ForkStack's backend routers/services/models, React frontend pages/lib, and CDK stacks. Read instead of running find/ls/grep to locate where a feature lives. Update it when adding or moving a router, service, model, page, or table.
---

# Code map

Two apps in one repo: FastAPI backend in `src/` (one Lambda), React (Vite) frontend in `web/`. Auth is Clerk. CDK (`infrastructure/`) deploys both.
**Maintenance: if you add/move/delete a router, service, model, React page, `lib/api` method, or DynamoDB table, update this file in the same PR.**

## Backend (`src/`)

Runs rooted at `src/` — modules import as top-level (`from services import ...`). `api.py` builds the FastAPI app, mounts one router per domain, and exports `handler = Mangum(app)` for Lambda. `local_app.py` wraps `api.app` with mock auth for local dev (`dev-local.sh`); the Lambda never imports it.

| Prefix | Router (`services/`) | Model (`models/`) | Table env var | Notes |
|---|---|---|---|---|
| `/recipes` | `recipe_service.py` | `recipe.py` (`RecipeIn/Out`, `InstructionStep`, `PhotoUploadIn/Out`, `URLIn`, `RecipeTag`) | `RECIPE_TABLE`, `SAVED_RECIPE_TABLE` | CRUD + `/{id}/pdf` (base64) + `/parse-url`, `/parse-html`, `/parse-text` (import) + `POST /photo-upload` (presigned S3 POST) + `POST/DELETE /{id}/save` (save another user's public recipe as a pointer) + `POST /{id}/copy` (own copy) |
| `/public` | `public_service.py` | `recipe.py` (`PublicRecipeSummary/Out`) | `RECIPE_TABLE` | **no sign-in**: `GET /recipes` (all public recipes, cached a minute) and `GET /recipes/{id}`; never returns the owner |
| `/users` | `user_service.py` | — | — | only `DELETE /me` (cascades app-data deletion). Identity/login/profile are **Clerk**, not here. |
| `/tags` | `tag_service.py` | `recipe.py::RecipeTag` | `RECIPE_TAG_TABLE` | list/get/create |
| `/meal-plan` | `meal_plan_service.py` | `meal_plan.py` | `MEAL_PLAN_TABLE` | GET/PUT by `?week=YYYY-MM-DD` |
| `/shopping-list` | `shopping_list_service.py` | `shopping_list.py` | `SHOPPING_LIST_TABLE` | `/generate`, GET, PUT by `?week=` |
| `/feedback` | `feedback_service.py` | `feedback.py` (`FeedbackIn/Out`) | — (no table) | `POST` files a bug/feature report as a GitHub issue; token from SSM (`GITHUB_FEEDBACK_PARAM`) or `GITHUB_FEEDBACK_TOKEN` |

Each service binds its own `boto3` table handle at **import time** (`table = dynamodb.Table(os.environ.get("X_TABLE", "default"))`) — tests patch `services.<name>.table`, not boto3.

### Shared backend pieces
- `dependencies.py` — `get_current_user` verifies the **Clerk** RS256 JWT against Clerk's JWKS (`CLERK_ISSUER`, cached) and returns the Clerk user id (`sub`); nearly every route depends on it. No shared secret. (There is no `utils/auth.py`/`security.py`/`recaptcha.py`/`secrets.py` — Clerk replaced homegrown auth.)
- `utils/db.py` — `scan_all(table, **kwargs)`; every service scan goes through it (a raw `table.scan().get("Items")` silently truncates past 1 MB).
- `utils/parser.py` — `recipe_scraper(url)` (recipe-scrapers + BeautifulSoup); outbound HTTP, why Lambda timeout is 29s.
- `utils/pdf.py` — `build_recipe_pdf` (reportlab).
- `utils/photos.py` — recipe photo storage: `presigned_upload` (POST policy), `owns_key` (validates a client-supplied `image_key`), `view_url` (presigned GET), `delete`. Bucket from `RECIPE_PHOTO_BUCKET`.
- `utils/ingredients.py` (`canonical_name/unit`, `clean_name`), `utils/quantity.py` (`parse_quantity`, `format_quantity`, `parse_servings`), `utils/categories.py` (`categorize` → grocery aisle) — the shopping-list aggregation stack.
- `scripts/` — `recipe_tags_backfill.py`, `migrate_per_week.py`, `backfill_amounts.py`, `export_openapi.py`: one-off tooling (**not** in the request path). `seed_local.py`: creates the tables and seeds 12 recipes for local dev (localhost endpoints only).
- `tests/` — `unit/` (patch `services.<name>.table`), `integration/` (real app), `conftest.py` + `helpers.py` (auth bypass).

## Frontend (`web/`, React 19 + Vite + TypeScript + Tailwind)

`web/src/main.tsx` mounts `<AuthProvider>` (from `lib/auth.tsx`; Clerk with `VITE_CLERK_PUBLISHABLE_KEY`, or a mock when `VITE_AUTH_MODE=mock`) around the router. `web/src/router.tsx` defines routes; `components/RequireAuth.tsx` gates the app routes. `web/src/App.tsx` is the shell (header: logo, Recipes / Meal plan / Shopping list links, per-page add buttons, account link, `<UserButton>`). Components import auth from `lib/auth`, never from `@clerk/clerk-react`.

| Route | Page (`web/src/pages/`) |
|---|---|
| `/` | `LandingPage` (public; signed-in users are redirected to `/recipes`, so mock auth always lands on `/recipes`) |
| `/privacy` | `PrivacyPage` (public; what is stored and who can see it) |
| `/discover` | `DiscoverPage` (public list of every public recipe, no sign-in) |
| `/r/:id`, `/r/:id/cook` | `PublicRecipePage`, `PublicCookPage` (a public recipe for anyone; Save, or sign up then save via `?save=1`) |
| `/sample`, `/sample/cook` | the same pages with `sample`: the recipe bundled in `web/src/sample/recipe.ts`, no API call |
| `/sign-in/*`, `/sign-up/*` | `SignInPage`, `SignUpPage` (embedded Clerk `<SignIn>`/`<SignUp>`) |
| `/recipes`, `/recipes/new`, `/recipes/:id`, `/recipes/:id/edit` | `RecipesPage` (Mine / Public / Saved), `RecipeFormPage`, `RecipeDetailPage` (another user's public recipe is read-only: Save or Remove, and Edit makes a copy) |
| `/recipes/:id/cook` | `CookModePage` (step-by-step view with step timers; outside the app shell, still behind `RequireAuth`) |
| `/meal-plan` | `MealPlanPage` |
| `/shopping-list` | `ShoppingListPage` |
| `/account` | `AccountPage` (profile, cooking preferences, data export/delete, "Report a problem" form; linked from the header settings icon) |

### Frontend lib (`web/src/lib/`)
- `api.ts` — the single typed fetch layer (`api.recipes/mealPlan/shoppingList/users/feedback`); attaches the auth token to every request. Base URL from `VITE_API_BASE` (falls back to the deployed API Gateway).
- `auth.tsx` — auth façade over Clerk with a mock (`VITE_AUTH_MODE=mock`): `AuthProvider`, `useAuth`, `useCurrentUser`, `SignInButton`, `UserButton`, `getAuthToken`.
- Shared views in `web/src/components/`: `RecipeView` (recipe hero, scaled ingredients, method; signed-in and public pages), `CookView` (cook mode for both), `PublicHeader`, `usePublicRecipe`, `Landing*` (landing page parts).
- `recipeSearch.ts` — `matchRecipe`: the recipes filter matches title, tags and ingredient names (client-side). `recipeImport.ts` — reads a ForkStack JSON export and creates the recipes (Account page, `RecipeImportSection`).
- `paths.ts` — `appUrl(path)`: prefixes `BASE_URL` for Clerk URL props (not for router `to=`).
- `photoUpload.ts` — `uploadRecipePhoto(file)`: downscales to 1200px JPEG, gets a presigned POST from `api.recipes.photoUpload`, uploads straight to S3, returns the `image_key`.
- `preferences.ts` — per-device cooking preferences in localStorage (week start, default servings, shopping-list view). New recipes always start private.
- `steps.ts` — `suggestIngredientsForStep`: guesses which ingredients a step uses (editor and cook mode).
- `duration.ts` — parse and format step/timer durations (`parseDuration`, `parseTimerInput`, `formatClock`).
- `useTimers.ts` — `useTimers` hook: kitchen timers for cook mode, stored as end times, with a beep on finish.
- `week.ts` — week helpers for the meal plan and shopping list (`weekStartOf`, `iso`, `currentWeekIso`, `MEALS`, `ALL_DAYS`).
- `categories.ts` — grocery-aisle order and labels (`CATEGORY_ORDER`, `categoryLabel`) for the shopping list; categories are assigned server-side.
- `quantity.ts` — `scaleQuantity`, `normalizeName` (client-side quantity scaling).
- `types.ts` — the API contract interfaces (Recipe, InstructionStep, PhotoUpload, MealEntry, ShoppingItem, ShoppingList, Tag).
- `imageHelper.ts` — `recipeImage(recipe)` (uploaded photo, else `imageForTags(tags, seed)` fallback: deterministic tag→image pick, seeded by recipe id so grids don't flicker).
- Identity comes from `useAuth().userId` (`lib/auth`); ownership-aware UI compares it to `recipe.owner_id`.

## Infrastructure (`infrastructure/`, entry `app.py`)
- `app_stack.py` — **AppStack**: DynamoDB tables (all `PAY_PER_REQUEST` and RETAIN: Recipe with the `OwnerIndex` GSI, RecipeTag, MealPlanWeek, ShoppingListWeek, SavedRecipe, plus the old MealPlan/ShoppingList until migration; no UserTable — identity is Clerk), private photo S3 bucket (RETAIN, `RECIPE_PHOTO_BUCKET`), `PythonFunction` Lambda from `src/` (`api.py::handler`, py3.12, 29s, 512MB), proxy `LambdaRestApi` with stage throttling. `CLERK_ISSUER`/`CLERK_AUTHORIZED_PARTIES` + table env vars + `ALLOWED_ORIGINS` + `GITHUB_FEEDBACK_*` set here; Lambda may read the feedback token from SSM. No Secrets Manager.
- `frontend_stack.py` — **FrontendStack**: S3 + CloudFront, SPA 403/404→index fallback, security-headers policy (CSP Report-Only, allows Clerk), deploys `web/dist-cloudfront`.

## Other
- `.github/workflows/` — `ci.yml` (backend tests, frontend typecheck + build, Playwright e2e on PRs), `deploy.yml` (on `main`: tests, `cdk deploy AppStack`, then `build:cloudfront` and `cdk deploy FrontendStack`; GitHub Pages is no longer used).
- `web/e2e/` — Playwright specs, run against the mocked local stack (moto + mock auth).
- `dev-local.sh` — local backend (moto + `src/local_app.py`); `DEPLOY.md` — deploy and AWS OIDC setup.
