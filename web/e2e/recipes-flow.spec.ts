import { expect, test } from "@playwright/test";

test.describe("meal plan", () => {
  test("shows the seeded week including an eating-out day", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/meal-plan");

    await expect(page.getByText("★ Anytime")).toBeVisible();

    // The phone layout shows one day at a time; the seeded eating-out entry is
    // on Wednesday, so it has to be selected before it can be asserted on.
    if (isMobile) {
      await page.getByRole("button", { name: /^WED/ }).click();
    }
    await expect(page.getByText("Eating out").first()).toBeVisible();

    // Rail counts come from the shopping list for the same week.
    await expect(page.getByText(/planned meals?$/).first()).toBeVisible();
  });
});

test.describe("recipe detail", () => {
  test("scales quantities without turning weights into fractions", async ({ page }) => {
    await page.goto("/recipes");
    await page.locator("button.index-row").first().waitFor();

    // Reach a detail page without depending on which recipe sorts first.
    await page.getByRole("button", { name: /^Mine \d+$/ }).click();
    await page.getByLabel("Filter recipes").fill("Creamy");
    await page.locator("button.index-row").first().click();

    const openDetail = page.getByRole("link", { name: /Open full recipe|Open recipe/ });
    await openDetail.first().click();

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "More servings" }).click();

    // Regression: scaling used to render "437 1/2 g".
    const ingredients = await page.locator("label").allInnerTexts();
    const weights = ingredients.filter((t) => /\d\s*g\b/.test(t));
    expect(weights.length).toBeGreaterThan(0);
    for (const line of weights) {
      expect(line).not.toMatch(/\d+\s+\d\/\d\s*g\b/);
    }
  });

  test("cook mode walks the steps", async ({ page }) => {
    await page.goto("/recipes");
    await page.locator("button.index-row").first().waitFor();
    await page.getByLabel("Filter recipes").fill("Creamy");
    await page.locator("button.index-row").first().click();

    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Cook mode" }).click();

    await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
    await page.getByRole("button", { name: /Next step/ }).click();
    await expect(page.getByText(/^Step 2 of \d+$/)).toBeVisible();
  });
});

test.describe("creating a recipe", () => {
  test("a saved recipe appears in the library", async ({ page }) => {
    const title = `E2E Test Loaf ${Date.now()}`;

    await page.goto("/recipes/new");
    await page.getByLabel("Recipe title").fill(title);
    await page.getByLabel("Quantity for ingredient 1").fill("2");
    await page.getByLabel("Unit for ingredient 1").fill("cups");
    await page.getByLabel("Ingredient 1 name").fill("flour");
    await page.locator("textarea").first().fill("Mix it and bake it.");

    await page.getByRole("button", { name: "Save recipe" }).click();

    // Saving a new recipe opens it; the library is one step back.
    await expect(page).toHaveURL(/\/recipes\/[^/]+$/);
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill(title);
    await expect(page.locator("button.index-row").first()).toContainText("E2E Test Loaf");
  });

  test("the checklist blocks a recipe with no title", async ({ page }) => {
    await page.goto("/recipes/new");
    await page.getByRole("button", { name: "Save recipe" }).click();
    await expect(page.getByText("Please add a recipe title.")).toBeVisible();
  });
});

test.describe("account screen", () => {
  test("is reachable from the header", async ({ page }) => {
    // Regression: the route existed but nothing linked to it, so cooking
    // preferences, export, delete and the bug reporter were all unreachable.
    await page.goto("/recipes");
    await page.getByRole("link", { name: "Account and settings" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("button", { name: "Report a problem" })).toBeVisible();
  });

  test("the bug reporter form renders", async ({ page }) => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Report a problem" }).click();
    await expect(page.getByLabel("Summary")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send report" })).toBeVisible();
  });
});

test.describe("step ingredient links", () => {
  test("suggests ingredients per step and lets you curate them", async ({ page }) => {
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Creamy");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Edit" }).click();

    // Step 2 names chicken, garlic, paprika and so on, so those are suggested
    // without anyone having curated the recipe.
    const chip = page.getByRole("button", { name: /^Remove .* from step 2$/ });
    await expect(chip.first()).toBeVisible();
    const before = await chip.count();
    expect(before).toBeGreaterThan(2);

    // Removing one freezes the suggestion into a curated list.
    await chip.first().click();
    await expect(chip).toHaveCount(before - 1);
    await expect(
      page.getByRole("button", { name: "Reset step 2 to suggested ingredients" }),
    ).toBeVisible();
  });
});

test.describe("cook mode timers", () => {
  test("starts a timer from the step and runs several at once", async ({ page }) => {
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Lentil");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Cook mode" }).click();

    // Step 1 says "for 25 minutes", so the duration is read from the text even
    // though nobody has set one in the editor.
    const startBtn = page.getByRole("button", { name: /Start .* timer/ });
    await expect(startBtn).toBeVisible();
    await startBtn.click();
    await expect(page.getByRole("button", { name: /Dismiss|Cancel/ }).first()).toBeVisible();

    // Step 2 says "for 20 minutes" -- starting it must not replace the first.
    await page.getByRole("button", { name: /Next step/ }).click();
    await page.getByRole("button", { name: /Start .* timer/ }).click();
    await expect(page.getByRole("button", { name: /Dismiss|Cancel/ })).toHaveCount(2);
  });

  test("a step with no stated duration offers no timer", async ({ page }) => {
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Lentil");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Cook mode" }).click();

    // Step 3 is "blend until smooth" -- no number, so no timer.
    await page.getByRole("button", { name: /Next step/ }).click();
    await page.getByRole("button", { name: /Next step|Last step/ }).click();
    await expect(page.getByRole("button", { name: /Start .* timer/ })).toHaveCount(0);
  });
});

test.describe("editing step timers", () => {
  test("a timer can be deleted and stays deleted", async ({ page }) => {
    // Regression: clearing the box fell back to the duration parsed from the
    // step text, so it snapped straight back and couldn't be removed.
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Lentil");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Edit" }).click();

    // Set it first, so the test doesn't depend on the seed still having one.
    const timer = page.getByLabel(/^Timer for step 1/);
    await timer.fill("25");
    await expect(timer).toHaveValue("25");

    await timer.fill("");
    await expect(timer).toHaveValue("");
  });

  test("accepts mm:ss for short steps", async ({ page }) => {
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Lentil");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Edit" }).click();

    const timer = page.getByLabel(/^Timer for step 1/);
    await timer.fill("1:30");
    await expect(timer).toHaveValue("1:30");
  });
});
