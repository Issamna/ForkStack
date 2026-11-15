# ForkStack implementation plan

Written 2026-11-14 for an agent picking this up with no prior context. It turns the review into ordered work. Read this file first. Open `docs/forkstack-review.md` for the evidence behind a task and `docs/review-mockups.html` for the pictures.

## What the owner has decided

The owner read the review and the mockups and approved every recommendation, with four changes, all to the landing page (mockup 1):

1. **Eyebrow:** use "A simple recipe book". This replaces the proposed "Recipes without the blog post". (This is my reading of the note "I like A simple recipe Book instead." If the owner meant the headline, they will say so when choosing in decision D1.)
2. **Headline: not agreed.** The proposed "Paste a link to any recipe and get just the ingredients and steps." covers only the best feature. The owner wants to brainstorm a better one. See decision D1. Do not build the hero until it is chosen.
3. **Remove the line under the buttons** ("It is free, has no ads, and has no limit on how many recipes you save."). The owner finds it tries too hard. Do not replace it with another claim line.
4. **The before-and-after uses a made-up blog page**, not a real one, so no real site is named. Build it as a plain, believable recipe-blog layout. Do not label it with a real site's name or invent statistics about it.

Recorded for later, **not to be built now**: after the landing page is redone, a three.js piece under the hero showing the features, possibly an AI-made video.

Where this plan and mockup 1 disagree, this plan wins. The mockup file was left unchanged so the owner's saved notes stay attached to the right items.

## Decisions still needed from the owner

Ask before starting the task that depends on each. Do not guess.

| # | Decision | Blocks |
|---|---|---|
| D1 | Landing headline. **Answered 2026-11-15: "Save recipes from any site, plan your week, and shop from one list."** | 5.1 |
| D2 | Commit `web/package-lock.json`? **Answered 2026-11-14: yes; CI and deploy use `npm ci`.** | 1.4 |
| D3 | Track `.ergo/` in git, or keep it local? **Answered 2026-11-14: keep it local (gitignored).** | 0.2 |
| D4 | Which analytics tool, if any. **Answered 2026-11-15: none for now; skip 6.3.** | 6.3 |
| D5 | Share links: show the method text and photo that came from another site, or only title, ingredients and a link to the source? **Answered 2026-11-15: show everything, credit and link the source. Revised the same day (see phase 8): no share tokens; Public/Private per recipe, public recipes readable and listed for anyone without an account, search engines may index them. Rate limiting: decided 2026-11-15, no per-client limiting; the existing stage throttle stays as it is.** | 8 |
| D6 | Domain name, and who registers it. Needed for a Clerk production instance. | 11 |
| D7 | What the footer says about who runs the site, and a contact address. **Answered 2026-11-15: "A personal project", no name; contact through the existing Report a problem form.** | 5.4 |
| D9 | Add this repo's real checks to the Ergo pipeline? **Answered 2026-11-14: yes, all five in the table under task 0.5. Done; pytest runs from `.venv`.** | 0.5 |
| D10 | Commit `design_handoff_forkstack_redesign/` or add it to `.gitignore`? **Answered 2026-11-14: gitignore it.** | 0.2 |
| D8 | Visual direction for every new screen or state. **Answered 2026-11-15: match the current app (palette and shared classes in the `ui-conventions` skill), no new look; screenshot each phase for the owner to review.** Name spelling (5.5): **ForkStack**. | 2, 3, 4, 5, 8 |

## Rules for this repo

- **2026-11-15: the owner said not to push anything to production.** Commit locally, one branch per phase, stacked on the previous phase. No pushes, no PRs, no deploys, no migrations run against AWS.

- **`main` is production.** A push to `main` deploys the backend and the frontend. Never push to it. One branch and one PR per task group below: `git checkout main && git pull && git checkout -b <type>/<name>`. Types: `feat/`, `fix/`, `chore/`.
- **Commit and push only when the owner asks.** Before any push, run the `ship` skill. Never skip the checks, and never make one pass by weakening it (no `eslint-disable`, `@ts-ignore`, `.skip`, deleted tests, or loosened settings).
- **Before pushing:** `python -m pytest` from `src/`, `npm run typecheck` from `web/`, and `npm run test:e2e` from `web/` when the UI changed.
- **Never read values in `.env*` files.** Key names are fine.
- **Keep the security invariants** in `CLAUDE.md`: the SSRF-hardened fetch in `src/utils/parser.py` (`_fetch_html`, `assert_safe_url`, `_pin_host`), the photo key ownership check, docs and debug disabled in `src/api.py`, Clerk JWT verification.
- **Every DynamoDB table stays `PAY_PER_REQUEST`.**
- **Before adding any dependency,** confirm the package exists, is the one you mean, and is more than a few days old.
- **UI wording** is plain and specific. No jokes, hype or themed language.
- **Skills in this repo:** `code-map` (where things live), `ui-conventions` (read before touching a page), `verify` (how to see a change working), `finalize` (ship checklist). Start a session with `start-session` and end with `wrap-up`.

## Running it locally

`CLAUDE.md` is out of date on this. What works:

```bash
./dev-local.sh            # mock AWS (moto) + API on :8000, mock sign-in, seeded with 12 recipes
./dev-local.sh --no-seed  # same, with an empty database
cd web && npm run dev     # frontend on :5173
```

- No Docker and no Clerk sign-in. You are a fixed local user.
- `/` redirects to `/recipes`, so the landing page cannot be seen this way. To work on it, check how the redirect is decided in `web/src/pages/LandingPage.tsx` and the mock-auth setting in `web/.env.local` (key names only).
- Never run bare `uvicorn`. Without the script's environment it reads and writes the real AWS tables.

## State of the repo on 2026-11-14

- Production is current: everything through PR #6 (cook-mode timers) is merged and deployed.
- The working copy is on `feat/cook-mode-timers`, which is already merged. Local `main` is behind `origin/main`.
- Untracked: `docs/` (the review, mockups and this plan), `.ergo/`, `design_handoff_forkstack_redesign/`.
- `design_handoff_forkstack_redesign/` is a separate visual redesign. Its README describes an Angular app, which this repo is not. Treat it as a visual reference only.

## Order of work

Phases 0 to 5 are small and independent of each other after phase 0. Phases 7 to 13 build on each other as noted. Effort: S is under a day, M is a few days, L is a week or more.

| Phase | What | Effort | Needs |
|---|---|---|---|
| 0 | Housekeeping and the Ergo pipeline | S | D3, D9, D10 |
| 1 | Safety fixes | S | D2 for 1.4 |
| 2 | Failed loads and saves are shown | M | D8 |
| 3 | Import: honest results, easier to reach | M | D8 |
| 4 | Recipe to plan to cooking | M | D8 |
| 5 | Landing page and link preview | M | D1, D7, D8 |
| 6 | Logging, alarms, usage numbers | S | D4 for 6.3 |
| 7 | Recipes indexed by owner | M | |
| 8 | Public recipes for everyone, and saving them | M | 7, D5, D8 |
| 9 | More ways to import | M | 3 |
| 10 | Search, file import, cuts | M | |
| 11 | Domain and Clerk production | M | D6 |
| 12 | Plan and list stored per week | M | |
| 13 | Households | L | 7, 12 |
| 14 | Shopping list and open recipe offline | M | 2 |
| 15 | Structured ingredients, generated types | L | |

---

## Phase 0: Housekeeping

**0.1 Get onto a clean base.** `git checkout main && git pull`. Delete the merged local branch `feat/cook-mode-timers`.

**0.2 Put the review in the repo.** Branch `chore/review-docs`. Add `docs/`. Add `.ergo/` only if D3 says so. Leave `design_handoff_forkstack_redesign/` alone unless the owner says otherwise.

**0.3 Fix the local-run section of `CLAUDE.md`** to match `dev-local.sh` (see "Running it locally" above). Also update `.claude/skills/code-map/SKILL.md`, which is missing the feedback router, the photo-upload endpoint, the landing and cook-mode pages, and several `web/src/lib` files (`auth.tsx`, `paths.ts`, `photoUpload.ts`, `preferences.ts`, `steps.ts`, `duration.ts`, `useTimers.ts`, `week.ts`, `categories.ts`).

**0.4 Rewrite `README.md`.** It still describes emailing PDFs. Describe the product as it is.

**0.5 Make the Ergo pipeline run this repo's checks (needs D9).** See "The Ergo pipeline" below. Do this before phase 1, so every later push is checked.

Done when: `main` is current, the docs are on a branch, a new agent following `CLAUDE.md` can start the app, and `ship plan` shows the tests, types and build running, not skipping.

## Phase 1: Safety fixes

Branch `fix/data-safety`. Each item is small. Do them before any feature work.

**1.1 Keep the recipe and tag tables if the stack is deleted.**
- File: `infrastructure/app_stack.py:33-50`. Add `removal_policy=RemovalPolicy.RETAIN` to `RecipeTable` and `RecipeTagTable`, as the other tables have (`:59`, `:69`, `:79`).
- Check: `cdk diff AppStack` shows only a deletion-policy change and no table replacement.

**1.2 Stop the shopping list reading other users' private recipes.**
- File: `src/services/shopping_list_service.py:55-60`. After fetching the recipe, skip it unless `recipe["owner_id"] == user_id` or `recipe.get("is_shareable")`.
- Also reject unknown or foreign recipe ids when saving a plan (`src/services/meal_plan_service.py:25-35`, model `src/models/meal_plan.py:9`), or filter them the same way.
- Test: in `src/tests/unit/test_shopping_list.py`, a plan entry pointing at another user's private recipe contributes no items.

**1.3 Delete photos when account data is deleted.**
- File: `src/services/user_service.py:26-36`. Fetch `image_key` along with `recipe_id` and delete each object through `utils/photos.py` before deleting the row.
- Test: `src/tests/unit/test_users.py`.

**1.4 Reproducible frontend builds (needs D2).**
- Remove `package-lock.json` from `.gitignore` (line 2), commit `web/package-lock.json`, and change `npm install` to `npm ci` in `.github/workflows/ci.yml` (lines 49 and 75) and `.github/workflows/deploy.yml` (lines 59 and 88).
- `CLAUDE.md` mentions a `deploy-frontend.yml` workflow that no longer exists; correct that in task 0.3.

Done when: tests pass, `cdk diff` is as described, CI is green.

## Phase 2: Failed loads and saves are shown

Branch `fix/visible-errors`. Mockup 5. This was seen in the running app: with the API stopped, Recipes shows "Your cookbook is empty", and a shopping-list tick looks saved and is gone after a reload.

**2.1 One place that knows whether a request failed.**
- Today every page fetches on mount and handles failure its own way. Add a small shared hook in `web/src/lib/` that returns data, loading, error and a retry function. Prefer a hook written here over a new dependency. If a library is wanted, ask the owner first.
- Use it in `RecipesPage.tsx:54-60`, `MealPlanPage.tsx:56-64`, `ShoppingListPage.tsx:30-40`, `RecipeDetailPage.tsx:32-49`, `CookModePage.tsx:20`, and the edit load in `RecipeFormPage.tsx:137-152`.

**2.2 Error states.**
- A failed load shows "We couldn't load your recipes. Check your connection and try again." with a "Try again" button. It never shows the empty-cookbook screen. Do not add reassurance the app cannot back, such as "your recipes are safe".
- The recipe page, cook mode and the edit form show the same kind of message, not "Loading…" forever.

**2.3 Failed saves.**
- Shopping-list ticks (`ShoppingListPage.tsx:64-71`) and plan changes (`MealPlanPage.tsx:67-71`): keep the change on screen, show "N changes are not saved yet" with "Retry now", and retry when the browser comes back online.
- Take care with the list's `saveSeq` guard, and with a list that was regenerated between the failed save and the retry.
- Also: the add-to-plan dialog on the recipes list (`RecipesPage.tsx:241-247`) and the export on the account page (`AccountPage.tsx:65-85`) have no failure handling.

**2.4 Tests.** Playwright: a spec that fails the list request and expects the error state, and one that fails a tick save and expects the unsaved banner. Existing specs are in `web/e2e/`.

Done when: stopping the local API and reloading each page shows an error with retry on every screen, and a tick made while it is down is either saved after it returns or still marked unsaved.

## Phase 3: Import, honest results and easier to reach

Branch `feat/import-results`. Mockup 2.

**3.1 Backend: separate fetching from parsing and say which path was used.**
- File: `src/utils/parser.py`. Split `recipe_scraper` (`:216-236`) into `fetch(url) -> html` and `parse(html, url) -> dict`. Keep every SSRF protection in the fetch half.
- Add `"source": "structured"` or `"heuristic"` to the returned dict (`_from_structured` `:239`, `bs4_scraper` `:291-313`).
- Add an overall deadline to the fetch, well under API Gateway's 29 seconds. Today `timeout=15` applies per socket operation across up to 5 hops (`:140-155`).
- Remove the FastAPI import from `utils/parser.py` if practical: raise a plain exception type and map it to HTTP in the route.
- File: `src/services/recipe_service.py:175-182`. Log the domain and the outcome. Do not return `str(e)` to the client.

**3.2 Parser tests against saved pages.**
- Add HTML fixtures under `src/tests/`: a page with schema.org recipe data, a page with none, a bot-challenge page served with status 200, a paywalled page. Write the fixtures by hand or trim real pages to the minimum; do not commit whole copyrighted articles.
- Test `parse` directly, including that `source` is set correctly.

**3.3 Frontend: three result states** in `web/src/pages/RecipeFormPage.tsx:228-260` and the card at `:701-730`.
- Structured: the current message.
- Heuristic: "This page has no recipe data, so this is a best guess at the ingredients and steps. Check every line before saving."
- Blocked or nothing found: the current backend messages. When phase 9 exists, add the ways forward.
- Update `web/src/lib/types.ts` for the new field.

**3.4 Do not overwrite without asking.**
- If the form already has a title, ingredients or steps, confirm before an import replaces them.
- On the edit form, remove the import card or put it behind an explicit "Replace from a URL" action.

**3.5 After saving, open the new recipe** (`RecipeFormPage.tsx:306` goes to the list today).

**3.6 Phone layout and empty state.**
- Below the `xl` breakpoint, show the import card above the editor (`RecipeFormPage.tsx:366`, `:701`).
- Give phones an import entry in the header (`web/src/App.tsx:50-55` hides it below `md`). The nav row is already cramped at 390px, so "Shopping list" is clipped; fix that at the same time.
- Empty cookbook (`RecipesPage.tsx:377-387`): a URL box with "Import", and "or type one in yourself" below. On desktop, the preview pane beside it should not say "Select a recipe to preview it." when there are none.

Done when: importing a Wikipedia article shows the best-guess message, importing a real recipe page shows the normal one, a second import asks first, and at 390px import is the first thing on the new-recipe page.

## Phase 4: Recipe to plan to cooking

Branch `feat/plan-and-cook-flow`. Mockups 4, 7 and 8. Today the path from importing a recipe to cooking it takes about ten clicks, with a dead end.

**4.1 "Add to plan" adds.** On the recipe page it is a plain link to `/meal-plan` (`RecipeDetailPage.tsx:205-208`). Open the day picker the recipes list already has (`RecipesPage.tsx:496-548`). Move that dialog into a shared component so both pages use one.

**4.2 "Cook" from the list preview.** Add a "Cook" button to the preview pane on the recipes list, next to "Add to plan" and "Open full recipe". Do not add other buttons there.

**4.3 One servings control.** The list preview has a "Scale ×1" dropdown and the recipe page has a − / + stepper. Use one control in both, and pass its value into cook mode (for example as a query parameter on `/recipes/:id/cook`).

**4.4 Cook mode shows all ingredients, scaled.**
- File: `web/src/pages/CookModePage.tsx:112-128`. Quantities are shown as stored; scale them with the same function the recipe page uses (`web/src/lib/quantity.ts`).
- Phone: an "All ingredients" button that opens the full list as a sheet.
- From about 900px wide: the full list in a column beside the step, with the current step's ingredients highlighted, and larger step text.

**4.5 Timers survive leaving cook mode.** `web/src/lib/useTimers.ts:51` holds them in component state. Keep them in `sessionStorage` keyed by recipe. Note: this was read in the code, not seen running, because no seeded recipe has a timer. Add one to the seed data (`src/scripts/seed_local.py`) and check the behaviour first.

**4.6 Accessibility of dialogs.** Give the plan and delete dialogs `role="dialog"`, `aria-modal`, a focus trap and Escape to close (`RecipesPage.tsx:497`, `RecipeDetailPage.tsx:368`). Check the contrast of 11–12px text in the `muted` colours (`web/tailwind.config.*`) against the cream background and darken where it fails 4.5:1.

Done when: from the recipes list, a recipe can be added to a day and cooked without visiting the plan page, and cook mode at 6 servings shows 600 g of rice for Chicken Fried Rice with every ingredient reachable.

## Phase 5: Landing page and link preview

Branch `feat/landing-page`. Mockups 1 and 6, as changed by the owner's notes above. Agree the look with the owner before building (D8).

**5.1 Hero copy (needs D1).**
- Eyebrow: "A simple recipe book".
- Headline: to be chosen with the owner. The owner's objection to the first proposal is that it names only the import. Starting options, all plain statements of the whole product:
  1. "Save recipes from any site, plan your week, and shop from one list."
  2. "Your recipes, your week's plan and your shopping list in one place."
  3. "Keep the recipe, skip the blog post, and plan your week from it."
  4. "From a recipe link to a week's shopping list."
  5. Keep the current headline, "The recipes you actually cook, in one place.", and let the subhead carry the import.
- Subhead: adjust to whichever headline is chosen, so the two together say: recipes are saved without the article around them, and the plan and shopping list come from what is saved.
- No claim line under the buttons.
- File: `web/src/pages/LandingPage.tsx:56-82`.

**5.2 A sample recipe anyone can open.**
- Primary button: "See a sample recipe". Secondary: "Start free".
- Build it without a backend change: a public route (for example `/sample`) that renders one recipe from data bundled in the frontend, using the real recipe view and cook mode components. This avoids an unauthenticated API route for now.
- Use a recipe the owner wrote, not one copied from a site.
- Route file: `web/src/router.tsx:18-53`.

**5.3 Before-and-after with a made-up page.**
- Left: a plain, believable recipe-blog layout built in markup (long introduction, an advert slot, a newsletter box, the recipe far down). No real site name, no invented statistics.
- Right: the sample recipe as fork-stack shows it.
- This replaces the hand-built product picture (`LandingPage.tsx:296-421`) or sits below it; agree which with the owner.

**5.4 Footer and trust (needs D7).**
- Who runs it, a short privacy page (what is stored, where, no ads or trackers), a contact address.
- "Export everything, any time" (`LandingPage.tsx:170`): exports recipes only today (`AccountPage.tsx:65-85`). Either extend the export to plans, lists and photos, or change the claim to "Export your recipes".
- The account page's "Delete everything" should say that the sign-in account itself is removed separately.

**5.5 Link preview.**
- File: `web/index.html`. Add a meta description, `og:title`, `og:description`, `og:image`, a Twitter card tag and a canonical link. Make one preview image.
- Use one spelling of the name everywhere. Today it is "Fork-stack" (`index.html:12`), "fork-stack" (landing page, manifest) and "ForkStack" (address, repo). Ask the owner which.

**5.6 Later, not now.** A three.js piece under the hero showing the features, possibly an AI-made video. Do not start this until the owner asks.

Done when: signed out on the deployed site, a visitor can open the sample recipe and its cook mode without an account, and pasting the address into a chat app shows a title, description and image.

## Phase 6: Logging, alarms, usage numbers

Branch `chore/observability`.

**6.1 Logging.** `src/api.py:19-26` sets up a logger that nothing uses. Add a global exception handler that logs with a request id, and log import outcomes by domain (from 3.1).

**6.2 Alarms.** `infrastructure/app_stack.py:179-186` has one alarm on Lambda errors. Add API Gateway 5xx, throttles (429) and Lambda duration. Move the alert email out of the code into configuration.

**6.3 Usage (needs D4).** Page views and a few events: import attempted, import succeeded, recipe added to plan, list generated, cook mode opened. Check the content security policy in `infrastructure/frontend_stack.py` allows whatever is chosen.

Done when: a failed import shows up in the logs with its domain, and an API outage raises an alarm.

## Phase 7: Recipes indexed by owner

Branch `feat/recipe-owner-index`.

- Today `list_all` and `search` scan the whole recipe table and filter in Python (`src/services/recipe_service.py:72-92`). Every user's list reads every user's recipes.
- Add a global secondary index on `owner_id` to `RecipeTable` (`app_stack.py:33-41`), `PAY_PER_REQUEST`. Query it in `list_all`, `search` and account deletion (`user_service.py:27-31`).
- Existing items already have `owner_id`, so no backfill is needed for the index itself. Confirm that every item has the attribute before relying on it.
- Until phase 8 removes Discover, shared recipes still need a path: a sparse index on a shared flag, or keep one scan for that tab only.
- Tests patch the module-level `table`; mock `query` where they mock `scan`.

Done when: listing recipes issues a query, not a scan, and all tests pass.

## Phase 8: Public recipes for everyone, and saving them

**Revised 2026-11-15 by the owner.** The first version built per-recipe share tokens. The owner found that more than was meant: the idea is private versus public recipes, with public ones open to everyone, no account needed. The share tokens, `ShareTokenIndex` and the migration script were removed before anything was deployed. Decisions:

- Each recipe is Public or Private (the existing `is_shareable` field; recipes already public stay public, so no migration).
- Anyone, signed in or not, can open a public recipe by its link and browse every public recipe on a public list page. Search engines may index them.
- Signed-in users can **save** another user's public recipe to their list. Saving keeps a pointer, not a copy: the owner's edits show. If the owner makes it private or deletes it, it disappears from the saver's list (and its ingredients from their shopping list).
- **Editing** a saved recipe makes the saver's own private copy, which replaces the saved one.

**Backend (done locally):** `public_service.py` (`GET /public/recipes`, `GET /public/recipes/{id}`, no sign-in, owner never returned); `POST`/`DELETE /recipes/{id}/save`, `POST /recipes/{id}/copy`; `SavedRecipeTable` (`user_id`, `recipe_id`), `PAY_PER_REQUEST`, RETAIN. The public list is a filtered scan cached for a minute per Lambda instance, so a recipe made private can stay on the list for up to a minute (its page stops working at once). Replace the scan with a sparse index if public recipes grow into the thousands.

**Frontend (to build):**
- Public/Private switch on the recipe form (plain wording: "Public: anyone can see it, without an account").
- Public pages outside sign-in: the list (`/discover`) and a recipe (`/r/:id`) with cook mode and print, crediting `import_source_url`. "Save" (signed out: sign up first, then save) and, for the owner, "Edit".
- The recipes list shows saved recipes marked as saved, with Remove. Opening a saved recipe is read-only; Edit asks to make a copy, then opens the copy in the editor.
- The signed-in Discover tab goes; the public list replaces it.

**Rate limiting: not adding any.** The owner decided on 2026-11-15 that a per-client limit is more than this project needs. The stage throttle that was already in `app_stack.py` (25 requests a second, burst 50, for all callers together) stays as it is, and the 4XX-burst alarm from phase 6 reports unusual traffic.

**Limit to know about:** a link preview per public recipe needs tags written by a server. GitHub Pages cannot do that. It becomes possible after phase 11.

Done when: a public recipe and the public list open in a private window without sign-in, a private recipe does not, saving and removing work, editing a saved recipe makes a copy, and a recipe the owner makes private disappears from savers' lists.

## Phase 9: More ways to import

Branch `feat/import-routes`. Needs 3.1.

- **`POST /recipes/parse-html`** taking `{url, html}` and running only the parse half. Cap the body size as the fetch does.
- **Share target:** add `share_target` to `web/public/manifest.webmanifest` pointing at `/recipes/new?import=1&url=…`, and read the parameter in `RecipeFormPage.tsx`. This works for the installed app on Android. Remember the app is served from `/ForkStack/` until phase 11.
- **Bookmarklet** for desktop that sends the current page's HTML to `parse-html` from the user's own browser. This is the route for sites that block the server fetch.
- **Paste the recipe text** as the last resort.
- Update the blocked-import message to offer these.

Done when: a recipe from a site that returns 403 to the server can be imported with the bookmarklet.

## Phase 10: Search, file import, cuts

- **Search across ingredients and tags** in the recipes filter (`RecipesPage.tsx:92-95` matches titles only). Client-side is enough while a user's recipes are all loaded.
- **Import from a file:** fork-stack's own JSON export first, then Paprika and Mealie exports. Confirm each format from a real export file before writing a parser.
- **Cut:** the `/ingredients` router and table if nothing uses them (`web/src/lib/api.ts` has no calls; the table is `RETAIN`, so removing it from the stack leaves the data in AWS — tell the owner), and the unused `api.recipes.search` client call (`api.ts:55-56`).
- **Aisle rules:** in the seeded list, lemon juice was under Beverages and rigatoni under Other. Review `src/utils/categories.py` against a real week's list and add tests for the fixes.

## Decisions recorded 2026-11-15 (end of session)

- **Households (phase 13): put off.** The design in `docs/households-design.md` stays as a proposal; its four questions are unanswered.
- **Domain and Clerk production (phase 11): put off.** The site stays on Clerk's development instance, served from CloudFront without a custom domain.
- **Deleting a sign-in account:** users run Delete everything first, then delete the sign-in account under Profile & sign-in (the Account and Privacy pages say this in that order). Requests through Report a problem are honoured. The owner checks that the Clerk dashboard allows users to delete their own accounts.
- **Sample recipe:** Parker House Rolls from Fannie Merritt Farmer's *The Boston Cooking-School Cook Book* (1910 revised edition, Project Gutenberg ebook 65061, public domain), text as printed.
- **Rate limiting:** none beyond the existing stage throttle (see phase 8).

## Phase 11: Domain and Clerk production

Needs D6. The owner must register the domain and create the Clerk production instance; an agent cannot do either.

- Serve the frontend from the domain. `FrontendStack` (`infrastructure/frontend_stack.py`) already builds S3 and CloudFront with base `/`.
- Move to a Clerk production instance. The issuer, API address and allowed origins are set in several places: `infrastructure/app_stack.py` (issuer, origins), `web/src/lib/api.ts:13`, the `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_BASE` GitHub repo variables (moved there from `web/.env.production` on 2026-11-15), and the content security policy in `frontend_stack.py`. Put them in one configuration source used by CDK and the frontend build.
- Existing users are in the Clerk development instance. With one user this is a re-sign-up, but the `owner_id` on existing data will change. Plan a one-off re-key of that user's data.
- Not verified in the review: Clerk's current limits and badge on development instances. Check Clerk's documentation.

## Moving to a private repository (2026-11-15)

The repository is going private. GitHub Pages does not serve private repositories on the free plan, so the site now comes from CloudFront (`FrontendStack`), built by `deploy.yml` with `npm run build:cloudfront`. Until there is a domain, the address is `https://ds0s04vkdxys7.cloudfront.net`, which is already in the API's allowed origins. Nothing is deployed yet. Owner steps, in order:

1. Merge and deploy. `deploy.yml` now deploys `FrontendStack` after `AppStack`.
2. Open https://ds0s04vkdxys7.cloudfront.net and sign in, to check it works.
3. In GitHub settings, turn off Pages, then change the repository's visibility to private.
4. Check that the repo variables still exist and that the Report a problem token can still create issues (issues become private with the repo).

Notes:

- GitHub Actions minutes for private repositories are limited on the free plan (2,000 a month). Each pull request runs `ci.yml` (backend tests, frontend build, Playwright), and each merge runs `deploy.yml`.
- Anything already public (forks, clones, caches) can't be recalled, though the secrets scan found nothing.

## Phase 12: Plan and list stored per week

**Done locally 2026-11-15; deploy steps:** deploying creates `MealPlanWeekTable` and `ShoppingListWeekTable` and points the Lambda at them, so plans and lists look empty until the migration runs. Run `src/scripts/migrate_per_week.py` (dry run, then `--apply`) right after the deploy, check a few weeks, then remove the old table definitions from `app_stack.py` (the tables stay in AWS; delete by hand). The frontend does not send `version` yet, so saves stay unconditional until it does.

- Today each user has one item holding every week, rewritten whole on every save with no condition (`src/services/meal_plan_service.py:31-34`, `shopping_list_service.py:27-31`). Two tabs overwrite each other, old weeks are never removed, and DynamoDB's 400 KB item limit is a ceiling.
- Re-key both tables to user plus week, one item per week. Use conditional writes with a version number. Expire old weeks with a TTL.
- Changing a table's key means a new table and a migration. Both tables are `RETAIN`. Write the migration as a script, run it against a copy first, and keep the old tables until the owner confirms.

## Phase 13: Households

Needs phases 7 and 12. Large. Write a short design and agree it with the owner before starting.

- A household that two or more accounts belong to, with one shared plan and one shared shopping list, and optionally shared recipes.
- Every route that checks `owner_id` needs to check household membership instead or as well.
- Invitations, leaving a household, and what happens to shared data when someone deletes their account.

## Phase 14: Shopping list and open recipe offline

Needs phase 2.

- The service worker caches nothing on purpose (`web/public/sw.js:1-11`); the concern in the code comment is a stale app talking to a live API.
- Keep it narrow: store the current week's list and the last opened recipe in the browser for reading, and queue ticks made offline using the unsaved-changes mechanism from 2.3. Do not cache the app bundle unless the owner agrees to take on cache invalidation.

## Phase 15: Structured ingredients and generated types

**Backend done locally 2026-11-15:** every save derives `amount`, `amount_max` (ranges) and `unit` (from `utils.ingredients.UNITS`) from the typed text, which is kept and shown as written. The shopping list reads the stored numbers. `shared/quantity-cases.json` pins one set of parse and format rules for both sides; the list now shows fractions ("2 1/2") like the recipe page. After deploying, run `src/scripts/backfill_amounts.py` (dry run, then `--apply`).

Large. Unblocks ingredient search on the server and merging "1 cup" with "200 g".

- Store quantity as a number and unit from a fixed list (`src/models/recipe.py:6-9` uses strings today), with a migration for existing recipes.
- One scaling implementation. Today the rules exist in `src/utils/quantity.py` and again in `web/src/lib/quantity.ts` and differ on fractions and ranges.
- Generate `web/src/lib/types.ts` from the API schema in CI. The schema can be exported at build time without serving it (`src/api.py` keeps docs disabled; do not re-enable them).

## The Ergo pipeline

Every push from this repo goes through Ergo's checks: a git pre-push hook and a Claude Code hook both run the gate, and a blocked push comes back as an error. Use the `ship` skill; do not run the checks one by one. The commands, run from the repo root:

```bash
S=/home/issam/project/ergo/bin/ship.mjs
node $S plan            # what will run and what will skip
node $S check --no-ai   # the fast checks only
node $S check           # everything, including the AI reviews
node $S pr --note "..." # gate, push the branch, open the PR (ask the owner first)
```

The project is at the **Live** level because its stage is Deploy. This is what `ship plan` showed on 2026-11-14:

| # | Check | Blocks a push? | Status in this repo |
|---|---|---|---|
| 1 | No secrets committed | Yes | Runs |
| 2 | Secrets in history (gitleaks) | Warns | Runs |
| 3 | Lint (`npm run lint`) | Yes | **Skips: no `package.json` at the repo root** |
| 4 | Types (`npm run typecheck`) | Yes | **Skips, same reason** |
| 5 | Tests (`npm run test`) | Yes | **Skips, same reason** |
| 6 | Build (`npm run build`) | Yes | **Skips, same reason** |
| 7 | Dependency vulnerabilities (`npm audit`) | Warns | Runs at the repo root, where there is no `package.json`; expect it to report nothing useful |
| 8 | Unused code (knip) | Warns | Runs |
| 9 | Risky code patterns (semgrep) | Warns | Runs |
| 10 | Duplicate code (jscpd) | Warns | Runs |
| 11 | Hype wording in `.tsx`, `.jsx`, `.html` | Warns | Runs. The pages in `docs/` have no hits. |
| 12 | GitHub workflow files (actionlint, zizmor) | Warns | Runs |
| 13 | Security review (Claude) | Yes | Runs on push |
| 14 | Code review (Claude) | Warns | Runs on push |

gitleaks, semgrep, actionlint and zizmor are installed on this machine.

**The gap.** The frontend's `package.json` is in `web/`, and the backend tests are Python, so checks 3 to 6 skip. As configured, a push is blocked only by a committed secret or the security review. Nothing in the pipeline runs `pytest`, the type check, the production build or the Playwright suite. GitHub's `ci.yml` does run them on every PR, so a broken change is caught there, but only after the push.

**Task 0.5 (needs D9).** Add checks to `.ergo/pipeline.json` under `checks`, each as a `run` command, then confirm with `ship plan`:

| Check to add | Command | Blocking | When |
|---|---|---|---|
| Backend tests | `cd src && python -m pytest -q` | Yes | commit, push |
| Frontend types | `cd web && npm run typecheck` | Yes | commit, push |
| Frontend build | `cd web && npm run build` | Yes | push |
| End-to-end tests | `cd web && npm run test:e2e` | Yes | push |
| Dependency vulnerabilities | `cd web && npm audit --omit=dev --audit-level=high` | No | push |

- The exact shape of a custom check is in the `ship` skill and `/home/issam/project/ergo/README.md` (Pipelines section). An entry looks like `"backend-tests": { "name": "Backend tests", "run": "cd src && python -m pytest -q", "after": "secrets" }`. Confirm the field names there before writing them.
- `web/` has no `lint` script and no linter configured. Adding one is a new dependency and new settings; ask the owner first. Until then, leave Lint skipping and say so.
- Change only this repo's `.ergo/pipeline.json`. The shared library at `/home/issam/project/ergo/data/pipelines.json` affects every project; do not edit it without asking.
- `.ergo/` stays local and gitignored (D3).

**Rules that come with the pipeline.**
- The gate refuses to run when there are uncommitted changes, because it reads the working folder. Commit or stash before pushing, and ask the owner which. Three folders are untracked today (`docs/`, `.ergo/`, `design_handoff_forkstack_redesign/`); settle them in phase 0 (D3, D10).
- Never bypass with `ERGO_SKIP=1` or `git push --no-verify` unless the owner says so in that conversation.
- Never make a check pass by weakening it.
- When a push is blocked, report which checks failed and the findings with file and line, then fix only if the owner asked for the change to go out.
- Warn-only findings do not block. Mention each in one line in the PR description.
- Decisions on recorded findings (fix, leave, later) are the owner's, made with `ship decide`.
- The security review reads the diff. For tasks 1.2, 3.1, 8 and 9, expect it to look at ownership checks and the fetch code, and leave the SSRF protections intact.

## How to use subagents

The owner wants this work done with subagents, on cheaper models where the work is mechanical. Spawn them only for the jobs below. A subagent starts with no context, so every brief must stand on its own.

**Who does what**

| Role | Model | Does | Does not |
|---|---|---|---|
| Lead (you) | The session's main model | Talks to the owner, decides order, writes briefs, reads every diff, runs the `ship` skill, opens PRs, anything touching auth, ownership, the fetch code, CDK or data migrations | Hand a decision to a subagent |
| Mapper | Haiku, `Explore` type | Finds where things are: every caller of a function, every `catch` block, every use of a component. Returns paths and line numbers. | Edit files |
| Builder | Sonnet, in its own worktree | Implements one well-specified task from this plan, with tests, and runs the fast checks | Push, open PRs, change settings, add dependencies, touch files outside its brief |
| Checker | Sonnet | Runs the app locally and walks a list of checks in Chrome, as the review's check did. Reports MATCHES, DIFFERS or COULD NOT CHECK with quoted on-screen text. | Edit files, touch production |

**What must stay with the lead**
- 1.1 (CDK change; read `cdk diff` yourself), 1.2 (ownership check), the fetch half of 3.1 (SSRF protections), all of phase 8's backend, phase 11, and the migrations in phases 12 and 15.
- Every commit message, push and PR.
- Every question to the owner.

**What can run at the same time.** Builders working in parallel must not share files. These pages are touched by several phases: `RecipesPage.tsx` (2, 3.6, 4.1, 4.2, 8, 10), `RecipeFormPage.tsx` (2, 3.3 to 3.6, 9), `RecipeDetailPage.tsx` (2, 4.1, 4.3), `CookModePage.tsx` (2, 4.4). So phases 2, 3 (frontend) and 4 run one after another, in that order.

| Round | In parallel | Then |
|---|---|---|
| A | 0.3 and 0.4 (docs, one builder) · 1.2 and 1.3 with tests (one builder) · lead does 0.1, 0.2, 0.5, 1.1 | Lead reviews, one PR for phase 0, one for phase 1 |
| B | Phase 2 frontend (one builder) · 3.1 and 3.2 backend (lead writes 3.1's fetch half, a builder writes the fixtures and parse tests) · 6.1 and 6.2 (lead, small) | Checker verifies phase 2 with the API stopped |
| C | 3.3 to 3.6 frontend (one builder, after phase 2 merges) · 5.5 link-preview tags (one builder) | Checker verifies import states at 390px and desktop |
| D | Phase 4 (one builder, after C merges) · 5.1 to 5.4 once D1, D7 and D8 are answered (one builder) | Checker verifies the flow from list to cook mode |
| E onward | Phase 7, then 8, 9, 10 one phase at a time; mappers first for 7 and 8 | Lead owns the backend of 7 and 8 |

**Brief template for a builder**

```
Repo: /home/issam/project/forkstack. Read CLAUDE.md, then docs/implementation-plan.md
sections "Rules for this repo" and task <N.N>. Read the ui-conventions skill before
touching a page.
Task: <one paragraph copied from the plan, with the files and line numbers>.
Out of scope: everything else. Do not edit files other than <list>.
Do not push, open a PR, add a dependency, or change lint, type or test settings.
Do not use eslint-disable, @ts-ignore, .skip or .only. Do not read .env values.
Tests: <which tests to add>. Run `python -m pytest` from src/ and `npm run typecheck`
from web/. If a check fails, report it; do not weaken it.
Commit on branch <name> with a plain message. Do not push.
Report in under 300 words: files changed, tests added, check results with output on
any failure, anything you could not do, and anything that looked wrong but was out
of scope.
```

**Brief template for a checker**

```
Repo: /home/issam/project/forkstack. Read .claude/skills/verify/SKILL.md.
Start the app: `./dev-local.sh` and `cd web && npm run dev`. Local only; never open
the production site or API. Never run bare uvicorn. Do not edit any file.
In a new Chrome tab, check each item and report MATCHES, DIFFERS or COULD NOT CHECK
with the on-screen text quoted: <numbered list taken from the task's "Done when">.
Check at desktop width and in a 390px frame. Stop everything you started and close
the tab. Report in under 400 words, differences first.
```

**After every subagent returns**
1. Read the diff yourself. A builder's report says what it meant to do, not what it did.
2. Re-run the checks through the `ship` skill, not by hand.
3. Send a checker when the UI changed.
4. Tell the owner what is done and what was verified, and ask before pushing.

## Left to do (2026-11-15, end of session)

All plan phases except 11 and 13 are built and committed on `feat/frontend-round-d` (local only, 50 commits ahead of `main`, not pushed). Backend tests, typecheck, build and the secrets scans pass. The full Playwright suite last passed at 26bd64d; the specs added after it (public-recipes, landing, signed-out, quantity, search-and-import, offline, the plan-and-cook servings test) have never run.

Before pushing:

1. The owner is reviewing the branch locally (`./dev-local.sh`, `npm run dev`). Apply their changes first.
2. Push the branch and open the PR. CI runs the e2e suite; expect some of the new specs to need fixes.
3. Set the `ALARM_EMAIL` repo variable (the deploy needs it).
4. Check the deploy role can deploy `FrontendStack` (deployed by `deploy.yml` for the first time).

Deploy:

5. Merge; `deploy.yml` deploys `AppStack`, then `FrontendStack`.
6. Straight after, run `src/scripts/migrate_per_week.py` (dry run, then `--apply`). Until then existing meal plans and lists look empty.
7. Then run `src/scripts/backfill_amounts.py`.
8. Open https://ds0s04vkdxys7.cloudfront.net and sign in. Nobody has signed in on production yet.

Private repo (steps in "Moving to a private repository" above):

9. Turn off GitHub Pages, then make the repo private.
10. Check the repo variables and that Report a problem still creates issues.
11. In the Clerk dashboard, check users can delete their own accounts.

AWS cleanup, by hand, after the deploy:

12. Delete the orphaned `IngredientTable`.
13. After the migration is checked, delete the old `MealPlanTable` and `ShoppingListTable` and remove them from `app_stack.py`.
14. Run the production check that every recipe has an `owner_id` (not run; permission was not given).

Known issues, not fixed:

- react-router high-severity advisory (affects RSC mode, which the app does not use).
- Workflow actions not pinned to a commit (pipeline warning).
- Sage on terracotta contrast is 4.2:1, under 4.5:1.
- Offline: a full reload offline fails (no bundle cache); ticks are lost if the page is left before reconnecting; Clerk's header sign-out does not clear the offline copies (they are kept per user).
- A recipe made private can stay on `/discover` for up to 60 seconds (Lambda cache).
- `app_stack.py` CORS still allows `issamna.github.io`; remove after the move.
- Type nullability differences between the API and `types.ts` are listed in `web/src/lib/api-contract.ts`.

Put off by the owner: phase 11 (domain, Clerk production), phase 13 (households), analytics (D4), per-client rate limiting.

## Prompt for the next agent

Give this to the agent that picks the work up. It is also in the Ergo wrap-up.

```
Continue the ForkStack work in /home/issam/project/forkstack, on the local branch
feat/frontend-round-d (not pushed).

Start with the start-session skill for forkstack. Read docs/implementation-plan.md,
starting with "Left to do (2026-11-15, end of session)". The owner was reviewing the
branch locally; ask what they found and apply it first.

Do not push, open a PR or deploy until the owner says so. When they do, use the ship
skill, then follow the numbered list in "Left to do". Do not run the Playwright
suite locally unless the owner asks; CI runs it on the PR.

Work as the lead: briefs, review and merge. Sonnet builders in worktrees do the
building. Build the plain version of what the owner describes.

Rules: main is production. Never weaken or skip a check, never read .env values,
never print a secret. Plain UI wording. Every DynamoDB table is PAY_PER_REQUEST.
End the session with the wrap-up skill.
```

---

## Not verified in the review

Check these before relying on them.

- Cook-mode timers were not seen running.
- The landing page was seen on production at desktop width only, and its buttons were not clicked.
- Phone checks used a 390px frame in a desktop browser, not a phone.
- The real account page was not seen (local mock mode shows a placeholder).
- Nobody signed in on production.
- Competitor prices marked "?" in the review.
- Findings marked "not re-checked" in the review came from a subagent's reading of the code.

## For every pull request

1. Tests added or updated for the change, and the full checks pass (`ship` skill).
2. The change was seen working in the running app, following the `verify` skill, and the description says what was checked and what was not.
3. `CLAUDE.md` and the `code-map` skill are updated if a router, service, model, page or table was added, moved or removed.
4. No new dependency without the checks above, and no visual change that the owner has not agreed.
5. The description says which task in this plan it completes.
