# ForkStack review

Date: 2026-11-14. Recommendations only; no existing file was changed.
Mockups: [`review-mockups.html`](review-mockups.html).

How this was produced: first drafts and the competitor research came from subagents reading the code and the web. I re-read the cited lines for every finding below except where a line says "not re-checked". Competitor facts come from vendor pages, app-store listings and roundup blogs, not from user forums; prices marked "?" were not confirmed.

The app was then run locally (`./dev-local.sh`, mock auth, seeded data, Chrome at 1920px wide and in a 390px frame) and the findings were checked against it. Findings marked **(observed)** were seen in the running app. The landing page was checked separately on production, signed out, at desktop width. Two things were not seen running: cook-mode timers (no seeded recipe has one), and the real account page (mock mode shows a placeholder). The phone checks used a 390px frame inside a desktop browser, not a phone.

## Short answer to the core question

As it stands, ForkStack will not catch on beyond you. The reasons are about access and reach, not about features:

1. A stranger cannot see it work without creating an account.
2. A user cannot send a recipe to anyone who is not a user.
3. The landing page sells storage ("a minimal recipe book"), which every competitor also sells, and hides the two things that are different.
4. Import, the first thing every new user does, fails on bot-protected sites with no fallback, reports a junk result with the same green tick as a good one, and on a phone sits below the whole editor.

The feature set itself is competitive. It matches Mealie (URL import, plan, aisle-grouped list, cook mode, PWA) without the self-hosting, and it is free with no recipe cap and no ads, which no hosted competitor found offers. That is a real opening, described under "Who it is for".

## Competition

| Tool | Where it runs | Price | Plan / list / cook mode | Why someone leaves it |
|---|---|---|---|---|
| Paprika | iOS, Android, Mac, Windows | One-time, paid per platform | Yes / yes / timers only | No web app, dated, pay again per device |
| Mela, Crouton, Pestle | Apple only | One-time or subscription | Varies | No Android, Windows or web |
| Recipe Keeper | iOS, Android, Mac, Windows | Free up to about 20 recipes, then paid | Yes / yes (aisles) / ? | Free cap, per-platform charges |
| Samsung Food (Whisk) | iOS, Android, web | Free with ads; Food+ about $6.99/mo (?) | Limited free / yes / paywalled | Ads over recipes, paywall |
| Copy Me That | Web, apps, extension | Free plus premium (?) | Yes / yes / ? | Reliability complaints (one source) |
| AnyList | iOS, Android, web | $9.99/yr; free tier about 5 imports | Yes / yes / ? | Imports and web are paid |
| JustTheRecipe | Web, iOS | Free up to 20 saves; about $13/yr (?) | No / no / no | Strip-only, save cap |
| Cooked.wiki, Recipe Filter | Web, Chrome extension | Free | No | Strip-only, nothing is kept |
| Plan to Eat | Web, apps | About $49–55/yr | Yes / yes / ? | Price |
| Deglaze and the AI video savers | Web, apps | About $50/yr | Yes / yes / yes | Price; accuracy unproven |
| Mealie, Tandoor | Self-hosted | Free | Yes / yes / yes | Needs Docker and a server |
| **ForkStack** | Web, installable | Free, no cap, no ads | Yes / yes (aisles, merged, scaled) / yes (step ingredients, timers) | See this review |

Most direct competitors for a free web recipe saver:

- **Mealie**: the same product, free. It loses only on needing a server.
- **JustTheRecipe / Copy Me That**: free and web-based, and both let you get a clean recipe without committing to anything first. ForkStack does not.
- **Samsung Food**: free, web, full feature set, but ad-supported.
- **Plan to Eat**: the benchmark for plan-to-list, at about $50 a year.

What ForkStack has that the others do not, in one place: free with no cap or ads, runs on any device with a browser, the shopping list is built from the plan with merged and scaled quantities, and cook mode shows the ingredients for each step with timers.

What it lacks that is now standard: a way in from the phone share sheet or a browser extension, a shareable recipe link, search beyond titles, and import that copes when the site blocks a server fetch. AI import from video or photos is a differentiator others charge for; I would not chase it.

## Who it is for

Besides you: **people who cook from recipe sites, plan the week, and do not live entirely on Apple devices.** That means Android phones, Windows laptops, or a household with a mix. Mela, Crouton and Pestle exclude them; Samsung Food shows them ads; Plan to Eat charges about $50 a year; Mealie needs Docker.

A second group follows from the first: **two people sharing one plan and one shopping list.** ForkStack cannot serve them yet because everything is keyed to one user.

Not a target: people saving recipes from TikTok and Instagram. That is a paid, AI-heavy contest between funded apps.

---

## 1. UI/UX

### Issues, by impact

1. **Failed loads look like empty data, and failed saves look like success. (observed)**
   - With the API stopped, `/recipes` showed "Your cookbook is empty / Add your first recipe to get started." and no error, for an account with 12 recipes (`web/src/pages/RecipesPage.tsx:59`). A failed plan load does the same in code (`MealPlanPage.tsx:59`).
   - With the API stopped, ticking a shopping-list item struck it through and the count changed to "46 of 47 still to get". After the API came back and the page was reloaded it read "47 of 47 still to get". No message at any point (`ShoppingListPage.tsx:71`; plan saves do the same, `MealPlanPage.tsx:70`).
   - This applies at every screen width. A shopping list is used in a shop on weak signal, which is where it bites.
2. **Import gives no signal about quality. (observed)**
   - A BBC Good Food page gave "✓ Imported 16 ingredients and 16 steps · check the quantities below". A Wikipedia article gave "✓ Imported 1 ingredients and 10 steps · check the quantities below", where the one ingredient was a paragraph of article text. Same green tick, same wording (`web/src/pages/RecipeFormPage.tsx:247-251`).
   - The second came from the last-resort guess, which takes list items containing a unit word and the first 10 long paragraphs (`src/utils/parser.py:291-313`). The response does not say which path was used.
   - A second import replaced the first in the form without asking (`RecipeFormPage.tsx:236-246`). The import card is also shown on the **edit** form, so one click there replaces an existing recipe's title, ingredients and steps in the form.
   - After saving you land on the list, not on the recipe you just made (`RecipeFormPage.tsx:306`).
3. **The loop "import → plan → list → cook" takes about 10 clicks on desktop and has a dead end. (observed)**
   - "Add to plan" on the recipe page only opens `/meal-plan`; no request is sent and nothing is added (`web/src/pages/RecipeDetailPage.tsx:205-208`). You then add the recipe again from the plan page. On one attempt the first click did nothing visible.
   - The preview pane on the desktop recipes list has "Add to plan" and "Open full recipe" but no "Cook mode", so cooking is always list → recipe → cook mode.
   - Nothing on the plan page leads to cooking that day's recipe.
4. **Cook mode shows only the ingredients matched to the current step, unscaled, and on desktop uses about a third of the screen. (observed)**
   - With servings set to 6 on the recipe page (600 g rice), cook mode showed "400 g cooked rice" (`web/src/pages/CookModePage.tsx:112-128`).
   - There is no way to see the full ingredient list from inside cook mode. The only controls are "‹ Recipe", back, and "Next step ›".
   - At 1920px the step sits in a centred column about 550px wide with the rest of the screen empty. A laptop or tablet on the counter has room for the whole ingredient list beside the step.
   - Scaling has two different controls that do not share state: a "Scale ×1" dropdown in the list preview and a − / + servings stepper on the recipe page. Neither reaches cook mode.
   - Timers held in component state and the stuck "Loading recipe…" on a failed fetch are from code only (`web/src/lib/useTimers.ts:51`, `CookModePage.tsx:20`); not re-checked, not observed.
5. **On a phone, import is hard to find, and the empty cookbook does not offer it. (observed in a 390px frame)**
   - The header shows only "+" (`web/src/App.tsx:50-55`), which opens a blank form. The nav row is cramped: "Shopping list" is clipped and scrolls sideways.
   - The import card comes after the title, ingredients and method, above "Photo" and "Before you save" (`RecipeFormPage.tsx:701-730`; the layout is a column below `xl`, `:366`). On desktop it is at the top of the right-hand column and there is an "Import from URL" link in the header, so this is a phone problem only.
   - The empty state says "Add your first recipe to get started." with a "Create recipe" button to the blank form (`RecipesPage.tsx:377-387`). On desktop the preview pane beside it says "Select a recipe to preview it."
6. **Shopping-list grouping has visible mistakes. (observed, seeded data)** Lemon juice appeared under Beverages and rigatoni under Other; "2 lb sweet potatoes" sat in an otherwise metric list. The grouping is `src/utils/categories.py` (not read). Seeded data may exaggerate this, but a first-time user judges the list by exactly these rows.
7. **Dialogs and small text miss accessibility basics.** From code, not re-checked: no `role="dialog"`, focus trap or Escape on the plan and delete dialogs (`RecipesPage.tsx:497`, `RecipeDetailPage.tsx:368`); 11–12px text in `#9A9385` and `#B3A897` on cream (`web/tailwind.config.*` muted tokens), which is roughly 3:1 and 2.4:1 by estimate.

What works well on desktop (observed): the recipes list with a live preview pane, the "Cooking this week" strip, the recipe page's action row, the plan page's "to buy" panel linking to the list, and the shopping list generating itself on open.

### Write-up and verdict

The screens are well made and consistent, and the details a cook notices are there: wake lock in cook mode, aisle grouping, per-step ingredients. The weakness is the first five minutes and the unhappy paths. A new user on a phone has to find import at the bottom of a form, gets no warning when the import was a guess, and is told the cookbook is empty when the network fails.

**Verdict: would not catch on in this state.** The quality is there for a daily user, more so on desktop than on a phone; the path to becoming one is not. All seven issues are small or medium fixes.

### Changes

1. Replace every empty `catch` with a visible "Couldn't load / couldn't save — retry" state. Never render an empty state on an error. (Mockup 5.)
2. Return where the import came from and say so: "Read from the page's recipe data" or "This site has no recipe data, so this is a best guess — check every line". Confirm before overwriting a form that already has content, and remove the import card from the edit form or put it behind "Replace from a URL". Go to the new recipe after saving. (Mockup 2.)
3. Close the loop: "Add to plan" opens the day picker wherever it appears; add "Cook" to the list preview and to each planned day. (Mockup 8.)
4. Cook mode: on wide screens show the full ingredient list beside the step; on phones add an "All ingredients" sheet. Use one servings control everywhere and carry its value into cook mode. (Mockups 4 and 7.)
5. On phones, make import the first thing: the import card above the editor, an import entry in the header, and an empty state that is a URL box with "or type one in" below it. (Mockup 2.)
6. Review the aisle rules against a real week's list.

The redesign handoff (`design_handoff_forkstack_redesign/README.md`) is visual only. It keeps the current structure, says to keep the existing empty-state copy, and addresses none of the changes above. Its README also describes an Angular app (`:16`, `:299`), which this repo is not.

---

## 2. Product owner

### Issues, by impact

1. **There is no way to send a recipe to a non-user.** Every route except the landing and sign-in pages is behind `RequireAuth` (`web/src/router.tsx:27-50`), and `GET /recipes/{id}` needs a signed-in user (`src/services/recipe_service.py:95-103`). This is the main way a recipe tool spreads and it is absent.
2. **"Public" means "published to every other user", which is the wrong feature.** The toggle reads "Public — shows in others' Discover" (`RecipeFormPage.tsx:410-432`). `list_all` returns every shareable recipe to every signed-in user (`recipe_service.py:72-79`). With one user, Discover is a permanently empty tab ("Check back later for recipes shared by the community.", `RecipesPage.tsx:372-375`). It also contradicts the landing page: "Most recipe apps want to be a social network. This one is a place to put recipes" (`LandingPage.tsx:155-158`).
3. **The product does four jobs and the pitch names one.** Save, plan, shop and cook are all built. The core loop (import → plan → generate list → cook) crosses four screens, and the recipe page's own "Add to plan" does not perform the step (UI/UX 3). The plan and list are what separate this from JustTheRecipe; they should be in the pitch, in order.
4. **No route in for people who already have recipes elsewhere.** Import is one URL at a time. There is no import from Paprika, Mealie or a JSON file, including ForkStack's own export (`AccountPage.tsx:65-85` writes JSON; nothing reads it).
5. **Nothing tells you whether anyone uses it.** No analytics or error reporting was found in `web/src` or `web/index.html` (subagent grep, not re-checked). The only signal is the "Report a problem" form, which files a GitHub issue (`src/services/feedback_service.py`).
6. **Dead surface.** `/ingredients` and its table are not called by the frontend (`web/src/lib/api.ts` has no ingredients calls); `/recipes/search` exists in the API client (`api.ts:55-56`) but no page uses it; `README.md` still describes emailing PDFs (reported, not re-checked).

### Write-up and verdict

The product is coherent for one person who already knows it. For anyone else it is missing the two things a recipe tool needs to travel: a link you can send, and a way to bring your existing recipes. It also carries a community feature that cannot work at this size and that the landing page argues against.

**Verdict: would not catch on as is; could find a small loyal audience** if it commits to "free, web-based, link in → week planned → list done" and adds share links. It will not beat funded apps on import breadth and should not try.

### Changes

1. **Replace Discover with share links.** A public read-only page per recipe that the owner turns on, with "Save to my fork-stack" for visitors. Show the source site and link to it (`import_source_url` is already stored, `src/models/recipe.py:32`), and mark the page `noindex`: the method text and photo came from someone else's site. (Mockup 3.)
2. **Fix the loop**: "Add to plan" adds; after planning, offer "Make the list"; from a planned day, "Cook".
3. **Add a household**: one shared plan and list for two or more accounts. This is the feature the second target group needs. Large; see architecture.
4. **Add import from a file**: ForkStack JSON first (cheap, completes the export), then Paprika and Mealie exports.
5. **Add privacy-respecting analytics and a count of failed imports by domain.** The second number tells you which sites to fix.
6. **Cut**: the Discover tab, the `/ingredients` router and table, the unused search client call. Rewrite `README.md`.

---

## 3. Marketing

### Issues, by impact

1. **The headline sells storage, not the difference.** Eyebrow: "A minimal recipe book" (`LandingPage.tsx:56-58`). Headline: "The recipes you actually cook, in one place." (`:59-61`). The line that matches how you describe the product, "no life story before the ingredients", is the third clause of the subhead (`:62-66`). "Paste a link" first appears in the body text of the first card under the hero (`:93-96`); on a 1568×703 desktop window that text is at the very bottom edge of the first screen.
2. **Nothing can be tried, and the product shot is invented.** Every button opens Clerk sign-up or sign-in (`:41-48`, `:68-78`, `:184-194`). The hero image is hand-built markup with made-up recipes (`:296-302`). JustTheRecipe and Cooked.wiki show a clean recipe before asking for anything.
3. **A shared link shows a blank card.** `web/index.html:12` is `<title>Fork-stack</title>` with no meta description, Open Graph or Twitter tags. The manifest has a usable description that the page does not reuse (`web/public/manifest.webmanifest:4`).
4. **The address is a GitHub project path, and sign-in runs on a Clerk development instance.** The app is served from `issamna.github.io/ForkStack/`, and `CLAUDE.md` ("Frontend deployment") states the Clerk instance is a dev one. Clerk development instances show a development badge on the sign-in form and have a user cap; I did not confirm the current cap. To a stranger, both read as "someone's test project".
5. **The name is written three ways**: "Fork-stack" (`index.html:12`), "fork-stack" (landing, manifest), "ForkStack" (URL, repo).
6. **The trust claims are thin or slightly off.** "Export everything, any time" (`LandingPage.tsx:170`) exports recipes only, without plans, lists or photos (`AccountPage.tsx:65-85`). The footer is a logo and a tagline (`:197-208`): no name, no privacy page, no contact. "Free" has no explanation of why or for how long.

### Write-up and verdict

The copy is clean and the tone is right. The problem is what it chooses to say first. "A place to put recipes" describes fifteen competitors. "Free, no ads, no cap, works on any device, and the shopping list builds itself from the plan" describes one.

**Verdict: the current page will not convert strangers**, because it asks for an account before showing anything and leads with the commodity claim. This is the cheapest of the four angles to fix.

### Changes

1. **Lead with the action and the outcome.** Suggested hero (mockup 1):
   - Headline: "Paste a link to any recipe and get just the ingredients and steps."
   - Subhead: "fork-stack saves the recipe without the article around it. You can then plan your week from what you have saved and get one shopping list for all of it."
   - Under the buttons: "It is free, has no ads, and has no limit on how many recipes you save."
2. **Show it working before sign-up.** Step one: a real "before and after" of one page (blog on the left, clean recipe on the right) plus a public sample recipe that opens in the real recipe view and cook mode. Step two, later: a live paste box, which needs rate limiting first (see architecture 1).
3. **Add link-preview tags**: title, description, `og:image`, canonical. One image, made once.
4. **Move to a domain** and a Clerk production instance. `FrontendStack` already exists for this.
5. **Pick one spelling** of the name.
6. **Add a footer that answers "who runs this?"**: your name, a short privacy page (what is stored, where, that there are no ads or trackers), a contact address, and the source repo if it is public. Change the export claim to match, or extend the export.

---

## 4. Potential users

Written from the position of a home cook who was sent the link.

### Issues, by impact

1. **"I can't see it without signing up."** Same evidence as marketing 2. Most people leave here.
2. **"I can't send this to my partner."** Same evidence as product 1. Related: my partner and I cannot share one plan or one list; each account has its own (`src/services/meal_plan_service.py:20`, keyed by `user_id`).
3. **"The site I use didn't import, and it just told me to type it in."** A blocked fetch returns "This site blocked the automatic import. You may need to add the recipe manually." (`src/utils/parser.py:164-168`). There is no second route such as importing from my own browser or pasting the text.
4. **"I'm on the recipe in my phone browser; how do I get it into the app?"** The manifest has no `share_target` (`web/public/manifest.webmanifest`), and there is no bookmarklet or extension. I have to copy the address, open the app, tap "+", scroll past the editor and paste.
5. **"I have 200 recipes in Paprika."** No bulk import (product 4).
6. **"What can I make with chicken?"** The filter matches titles only (`RecipesPage.tsx:92-95`).
7. **"It doesn't work in the supermarket."** The service worker is network-only by design (`web/public/sw.js:1-11`, `web/index.html:14-18`). The shopping list and an open recipe are the two screens used where signal is worst, and a failed tick is silent (UI/UX 1).
8. **"Who has my recipes?"** No name, privacy page or contact (marketing 6). "Delete account data" removes the app's data but not the sign-in account (`src/services/user_service.py:20-24` says so in a comment; the screen wording was not re-checked), and uploaded photos stay in storage (architecture 6).

### Write-up and verdict

A home cook who gets past sign-up and whose first link imports cleanly would probably like this more than what they use now, especially on Android or a laptop. Too few will reach that point: sign-up comes before any proof, the first import is a coin toss on the big sites that block server fetches, and there is no way to bring an existing collection or a second person.

**Verdict: individual users who get through would stay; almost none would arrive or bring anyone.** The cook who plans weekly on non-Apple devices has a real reason to pick it over the alternatives. They need to be able to find that out in under a minute.

### Changes

1. A public sample recipe and share links (product 1, marketing 2).
2. `share_target` in the manifest so "Share → fork-stack" works from an installed Android app, pointing at `/recipes/new?import=1&url=…`. Add a bookmarklet for desktop.
3. A second import route for blocked sites: the bookmarklet or share target sends the page's HTML from the user's own browser, and "paste the recipe text" as the last resort.
4. Search across ingredients and tags.
5. Keep the current week's shopping list and the open recipe available offline, read-only, and queue ticks. This is narrower than general offline support and avoids the stale-bundle problem the code comment is worried about.
6. The footer and privacy page (marketing 6); delete photos with the account.

---

## 5. Architecture

### Risks, by impact

1. **Import has one route and it is the weakest part of the core job.**
   - One synchronous fetch from a Lambda, with a desktop Chrome user-agent (`src/utils/parser.py:18-21`, `:140-155`). Sites that block datacenter addresses return 403 and the user is told to type it in (`:164-168`). A challenge page served with status 200, or a page rendered by JavaScript, falls through to the heuristic or to "Couldn't find a recipe on that page." (`:226-236`).
   - The heuristic result carries no marker (`:291-313`), so the client cannot warn (UI/UX 2).
   - Fetching and parsing are one function (`recipe_scraper`, `:216-236`), so HTML from any other source (extension, share target, paste) has no entry point.
   - `timeout=15` is per socket operation across up to 5 hops (`:140-155`), with API Gateway cutting off at 29 s. The route's catch-all returns `str(e)` to the client and logs nothing (`src/services/recipe_service.py:175-182`).
   - Tests cover ingredient-line parsing and the SSRF guard only; nothing exercises `recipe_scraper`, `_from_structured` or `bs4_scraper` against saved pages (`src/tests/unit/test_parser.py`, two test classes).
2. **Every recipe list reads every user's recipes.** `list_all` and `search` scan the whole table and filter in Python (`recipe_service.py:72-92`). The table's only key is `recipe_id` (`infrastructure/app_stack.py:33-41`). The list is fetched on each visit to the recipes and plan pages. Cost and latency grow with total recipes across all users, and on-demand billing charges for every item scanned. Account deletion and the tag and ingredient lists scan too (`src/services/user_service.py:27-31`).
3. **Two access-control gaps that matter once there is a second user.**
   - The shopping list reads any recipe id found in the caller's meal plan with no owner or shareable check (`src/services/shopping_list_service.py:55-57`), and the meal plan accepts any `recipe_id` (`src/models/meal_plan.py:9`). A user who knows the id of someone's private recipe can read its title and ingredients through a generated list. Ids are UUIDs, so this needs a leaked id, but it is a real hole in "private by default".
   - Deleting account data removes recipe rows but not their photos (`user_service.py:26-36`); the bucket is retained.
4. **The recipe table can be deleted with the stack.** `RecipeTable` and `RecipeTagTable` set no `removal_policy` (`app_stack.py:33-50`), which in CDK means destroy; the other tables and the bucket are `RETAIN` (`:59`, `:69`, `:79`, `:103`). Point-in-time recovery is on but goes with the table.
5. **Plan and list are one item per user holding every week.** Each save reads the whole item, replaces one week and writes it back with no condition (`src/services/meal_plan_service.py:31-34`, `shopping_list_service.py:27-31`). Two tabs or two devices overwrite each other, old weeks are never removed, and DynamoDB's 400 KB item limit is a ceiling that a year or two of weekly use approaches. A shared household plan would make the overwrite routine.
6. **Errors are invisible on both sides.** No module logs anything (`src/api.py:19-26` configures a logger that nothing calls). The only alarm is Lambda errors (`app_stack.py:179-186`); HTTP 5xx responses returned by the app, throttles and slow requests raise nothing. The frontend swallows failures (UI/UX 1). The throttle is one bucket for everyone at 25 requests a second (`app_stack.py:198-201`), so one abusive client throttles all users, and the UI shows that as empty pages.
7. **Ingredients are free text and the scaling rules exist twice.** Quantity and unit are strings (`src/models/recipe.py:6-9`, not re-checked). Scaling is implemented in `src/utils/quantity.py` and again in `web/src/lib/quantity.ts` with different handling of fractions and ranges (reported, not re-checked). The list merges on name and unit only, so "1 cup" and "200 g" of the same thing stay separate. This limits ingredient search and cross-unit merging; it does not block anything recommended above.
8. **Types are copied by hand and the build is unpinned.** `web/src/lib/types.ts` mirrors `src/models/*.py` manually. CI runs `npm install` with no committed lockfile (`.github/workflows/ci.yml:48-49`), so a deploy can pick up dependency versions that were never tested.
9. **The local-run instructions are wrong.** `CLAUDE.md` ("Running the whole app locally") describes DynamoDB Local in Docker, real Clerk sign-in and `./dev-local.sh --seed user_xxx`. The script now runs a moto mock with mock auth as a fixed local user, seeds by default, and takes `--no-seed` (`dev-local.sh:1-17`). Anyone following the document, including an agent, starts from the wrong place. Small to fix.
10. **Frontend data handling.** No shared cache: each page fetches on mount and holds its own copy, which is why failures are handled differently on every page. Reported, not re-checked: all pages are imported eagerly (`web/src/router.tsx:3-12`). The Clerk issuer, API address and allowed origins are set in several places (`app_stack.py`, `web/src/lib/api.ts`, `frontend_stack.py`), so the move to a domain touches each.

### Verdict

**The architecture supports most of what is recommended, with three exceptions.**

- Supported now, with small changes: landing page, link-preview tags, error states, import-first layout, the import quality marker, "Add to plan", cook-mode ingredients, footer, JSON import, a public sample recipe.
- Needs work first:
  - **Share links and any unauthenticated endpoint** need per-client rate limiting (the single global throttle is not enough) and the ownership fix in risk 3.
  - **A second import route** needs fetch and parse split apart (risk 1). That is small.
  - **Households** need the plan and list re-keyed (risk 5) and an owner index (risk 2). That is the one large piece.
- A single Lambda with DynamoDB is a reasonable shape for this product up to a few thousand users once the scan is replaced. There is no reason to change the platform.

### Refactors

| # | Refactor | Effort | Unblocks |
|---|---|---|---|
| 1 | Set `RETAIN` on the recipe and tag tables | S | Removes the worst data-loss path |
| 2 | Check owner or shareable when the shopping list reads a recipe; delete photos on account deletion | S | Honest "private by default"; safe second user |
| 3 | Split `recipe_scraper` into `fetch(url)` and `parse(html, url)`; add `POST /recipes/parse-html`; return `source: "structured" \| "heuristic"`; add an overall fetch deadline | S | Share target, bookmarklet, paste fallback, the quality warning |
| 4 | Parser tests against saved HTML pages (structured data, none, challenge page, paywall) | S | Changing the parser without breaking sites |
| 5 | Log in a global exception handler and in parse-url (domain and outcome); alarms on API 5xx, throttles and duration | S | Knowing which imports fail; knowing when it is down |
| 6 | One fetch layer in the frontend with a shared error and retry state (a small hook, or TanStack Query) | M | UI/UX 1 everywhere at once; caching; fewer list calls |
| 7 | Commit the lockfile and use `npm ci` | S | Reproducible deploys |
| 8 | Index recipes by `owner_id` and query instead of scanning; backfill | M | Growth past a few hundred users; share links; households |
| 9 | Public share token on a recipe plus an unauthenticated read route, with per-IP limits (CloudFront in front, or API Gateway usage plans) | M | Share links, the public sample, a live landing demo |
| 10 | Re-key plan and list to one item per user and week, with conditional writes and expiry of old weeks; migrate | M | Removes the size ceiling and the overwrite; prerequisite for households |
| 11 | Domain, Clerk production instance, and one config source for issuer, API address and origins | M | A shareable address; removes the dev badge and cap |
| 12 | Household model: shared ownership of plan, list and optionally recipes, checked per route (needs 8 and 10) | L | The two-person target group |
| 13 | Narrow offline: cache the current week's list and the open recipe, queue ticks | M | Use in a shop and at the stove |
| 14 | Structured ingredients (numeric quantity, unit list) with one scaling implementation; generate `types.ts` from the API schema in CI | L | Ingredient search, cross-unit merging, one source of truth |

Suggested order: 1, 2, 7 (an afternoon, removes real risk) → 3, 4, 5 (import becomes fixable and measurable) → landing page and share links (9, with 8) → 11 → 10, 12.

---

## Checking the mockups against the current app

Open `docs/review-mockups.html` in a browser (double-click it; there is no build step). Each mockup has a "Now" panel and a "Proposed" panel.

To see the current app yourself: run `./dev-local.sh` in one terminal and `cd web && npm run dev` in another, then open `http://localhost:5173`. It signs you in as a local test user with 12 seeded recipes. Screenshots from the check on 2026-11-14 are in the session scratchpad (temporary; say if you want them copied into `docs/`).

| Mockup | Where to look | What to confirm | Checked locally? |
|---|---|---|---|
| 1. Landing page | `https://issamna.github.io/ForkStack/` in a private window (local mock auth skips this page) | Eyebrow "A minimal recipe book", the headline, the two buttons, every button opens a sign-up or sign-in dialog. "Paste a link" is in the first card below the hero. | Yes, signed out on production at desktop width on 2026-11-14: eyebrow, headline, buttons and product picture match. Buttons were not clicked. Phone width not seen. |
| 2. Import on a phone | Narrow the browser to about 390px, go to Recipes | Header shows only "+", which opens a blank form. "Import from a URL" comes after Method, above Photo. | Yes, in a 390px frame |
| 2b. Empty state | Run `./dev-local.sh --no-seed` | "Your cookbook is empty", "Create recipe"; on desktop the pane beside it says "Select a recipe to preview it." | Yes |
| 2c. Import result | `/recipes/new`: import a BBC Good Food recipe, then `https://en.wikipedia.org/wiki/Chili_con_carne` | Both show a green "✓ Imported N ingredients and N steps · check the quantities below". The second replaces the first without asking. Do not save. | Yes |
| 3. Sharing | Edit a recipe, switch Visibility to Public (do not save); open the Discover tab; `curl -i localhost:8000/recipes/<id>` | Hint "shows in others' Discover"; Discover shows "Check back later for recipes shared by the community."; the curl returns 401. | Yes |
| 4 and 7. Cook mode | Open Chicken Fried Rice, press + to 6 servings, press "Cook mode" | "For this step" shows 400 g rice, not 600 g. No way to see all ingredients. On a wide window most of the screen is empty. | Yes. Timers not checked. |
| 5. Failed load and save | Stop the API (Ctrl-C in the `dev-local.sh` terminal stops everything; to keep the data, stop only the `uvicorn` process), reload Recipes; then on Shopping list tick an item with the API down, restart it, reload | "Your cookbook is empty" with the API down. The tick shows, then is gone after reload. No message either time. | Yes |
| 6. Link preview | Paste the production address into a chat app's message box, or view the page source | Title "Fork-stack", no description or image tags. | Tags confirmed absent in the local page head; preview card not seen |
| 8. Recipes list and the loop | Recipes at desktop width: click a recipe, read the preview pane's buttons; open a recipe and press "Add to plan" | Preview has "Add to plan", "Open full recipe" and an edit icon, no "Cook mode", and a "Scale ×1" dropdown. On the recipe page "Add to plan" opens the plan page and adds nothing. | Yes |
