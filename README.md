# ForkStack

ForkStack is a personal recipe app. You keep your recipes in one place, plan meals by week, and generate a shopping list from the plan.

## What it does

- **Recipes.** Create and edit recipes with ingredients, steps, servings and tags. Import a recipe from a URL. Attach a photo. Export a recipe as a PDF.
- **Meal plan.** Assign recipes to days and meals for a given week.
- **Shopping list.** Generate a list from a week's meal plan. Quantities are scaled by servings and combined across recipes, and items are grouped by grocery aisle. Checked, removed and custom items are kept when you regenerate.
- **Cook mode.** A step-by-step view of a recipe with timers for each step.
- **Sign-in.** Accounts and sign-in are handled by Clerk. Each user sees their own recipes, and can make any recipe public: anyone can then see it, with or without an account, and signed-in users can save it to their own list.

## Stack

- Backend: FastAPI on a single AWS Lambda behind API Gateway, with DynamoDB for data and a private S3 bucket for recipe photos.
- Frontend: React 19, Vite, TypeScript and Tailwind.
- Auth: Clerk. The backend verifies Clerk's session JWT against its public keys.
- Infrastructure: AWS CDK (Python), in `infrastructure/`.

## Run locally

No Docker, AWS account or Clerk instance is needed. The database is a moto mock of DynamoDB and S3, and sign-in is a mock that always signs you in as one local user.

```bash
./dev-local.sh              # mock AWS + API on :8000, seeded with 12 recipes
./dev-local.sh --no-seed    # same, empty database
cd web && npm run dev       # frontend on http://localhost:5173
```

For the frontend to use mock sign-in, copy `web/.env.example` to `web/.env.local` and uncomment the three mock lines (`VITE_AUTH_MODE`, `VITE_MOCK_USER_ID`, `VITE_API_BASE`). In this mode `/` redirects to `/recipes`, so the landing page is not shown locally.

Do not start `uvicorn` directly. Without the environment that `dev-local.sh` sets, the API reads and writes the real AWS tables.

## Tests

```bash
cd src && python -m pytest      # backend
cd web && npm run typecheck     # frontend types
cd web && npm run test:e2e      # Playwright, against the mock local stack
```

## Deploy

`main` is production. A push to `main` runs `.github/workflows/deploy.yml`, which runs the tests, deploys the backend (`cdk deploy AppStack`), then builds the frontend and deploys it to S3 and CloudFront (`cdk deploy FrontendStack`). The site is served from CloudFront; GitHub Pages is no longer used. Never push directly to `main`: open a pull request so `ci.yml` runs first. See `DEPLOY.md` for the one-time AWS setup and `CLAUDE.md` for the full workflow.
