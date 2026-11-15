import { expect, test, type Page } from "@playwright/test";

const TITLE = "Chicken Fried Rice";
// Seeded with no plan entry, so "Add to plan" has something to add.
const UNPLANNED = "Halloumi & Pepper Flatbread";

const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  isMobile: false,
  hasTouch: false,
};
const PHONE = { viewport: { width: 390, height: 844 } };

/** Select a recipe in the list. Both layouts have a filter and index rows. */
async function selectInList(page: Page, title: string) {
  await page.goto("/recipes");
  await page.locator("button.index-row").first().waitFor();
  await page.getByLabel("Filter recipes").fill(title);
  await page.locator("button.index-row").first().click();
}

/** Open a recipe's page from the list, whichever layout the list is in. */
async function openRecipePage(page: Page, title: string) {
  await selectInList(page, title);
  await page
    .getByRole("link", { name: /Open full recipe|Open recipe/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test.describe("add to plan from the recipe page", () => {
  test("the day picker opens, adds the recipe, and the page shows it as planned", async ({
    page,
  }) => {
    await openRecipePage(page, UNPLANNED);
    await page.getByRole("button", { name: "Add to plan" }).click();

    const dialog = page.getByRole("dialog", { name: "Add to plan" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Day").selectOption("sun");
    await dialog.getByLabel("Meal").selectOption("lunch");
    await dialog.getByRole("button", { name: "Add to plan" }).click();

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/recipes\/[^/]+$/);
    await expect(page.getByText(/^Planned [A-Z]{3}$/)).toBeVisible();
  });

  test("a failed save shows an error and keeps the dialog open", async ({ page }) => {
    await page.route("**/meal-plan?week=*", (route) =>
      route.request().method() === "PUT" ? route.abort() : route.continue(),
    );
    await openRecipePage(page, UNPLANNED);
    await page.getByRole("button", { name: "Add to plan" }).click();

    const dialog = page.getByRole("dialog", { name: "Add to plan" });
    await dialog.getByRole("button", { name: "Add to plan" }).click();

    await expect(dialog.getByRole("alert")).toContainText(
      "We couldn't add this to your plan",
    );
    await expect(dialog).toBeVisible();
  });
});

test.describe("dialogs", () => {
  test("Escape closes the plan dialog and focus goes back to its button", async ({
    page,
  }) => {
    await openRecipePage(page, UNPLANNED);
    const opener = page.getByRole("button", { name: "Add to plan" });
    await opener.click();

    const dialog = page.getByRole("dialog", { name: "Add to plan" });
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("Tab stays inside the plan dialog", async ({ page }) => {
    await openRecipePage(page, UNPLANNED);
    await page.getByRole("button", { name: "Add to plan" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to plan" });

    // Day, Meal, Cancel, Add to plan, then round again: more presses than
    // there are controls, so focus would leave the dialog if it could.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
  });

  test("the delete dialog is labelled, closes on Escape and returns focus", async ({
    page,
  }) => {
    await openRecipePage(page, UNPLANNED);
    const opener = page.getByRole("button", { name: "Delete", exact: true });
    await opener.click();

    const dialog = page.getByRole("dialog", { name: "Delete this recipe?" });
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    // Escape must not have deleted anything.
    await expect(page.getByRole("heading", { level: 1, name: UNPLANNED })).toBeVisible();
  });
});

test.describe("from the list to cook mode (desktop)", () => {
  test.use(DESKTOP);

  test("the list preview adds to the plan without visiting the plan page", async ({
    page,
  }) => {
    await selectInList(page, UNPLANNED);
    await page.getByRole("button", { name: "Add to plan" }).click();

    const dialog = page.getByRole("dialog", { name: "Add to plan" });
    await dialog.getByLabel("Day").selectOption("sat");
    await dialog.getByRole("button", { name: "Add to plan" }).click();

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/recipes$/);
  });

  test("the plan entry keeps the servings picked in the preview", async ({
    page,
  }) => {
    await selectInList(page, UNPLANNED);

    // Seeded at 2 servings: one press of "+" makes 3.
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("button", { name: "Add to plan" }).click();

    const dialog = page.getByRole("dialog", { name: "Add to plan" });
    await dialog.getByLabel("Day").selectOption("fri");
    const saved = page.waitForRequest(
      (r) => r.method() === "PUT" && r.url().includes("/meal-plan?week="),
    );
    await dialog.getByRole("button", { name: "Add to plan" }).click();

    const body = (await saved).postDataJSON() as {
      entries: { title: string; day: string | null; servings: number | null }[];
    };
    // Earlier tests plan the same recipe on other days.
    const entry = body.entries.find(
      (e) => e.title === UNPLANNED && e.day === "fri",
    );
    expect(entry?.servings).toBe(3);
  });

  test("Cook in the preview opens cook mode at the chosen servings", async ({
    page,
  }) => {
    await selectInList(page, TITLE);

    // Seeded at 4 servings: two presses of "+" make 6.
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("link", { name: "Cook", exact: true }).click();

    await expect(page).toHaveURL(/\/recipes\/[^/]+\/cook\?servings=6$/);
    await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
  });

  test("cook mode at 6 servings shows 600 g of rice, with every ingredient beside the step", async ({
    page,
  }) => {
    await selectInList(page, TITLE);
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("link", { name: "Cook", exact: true }).click();

    const column = page.getByRole("complementary", { name: "All ingredients" });
    await expect(column.getByText("600 g")).toBeVisible();
    await expect(column.getByText("cooked rice")).toBeVisible();
    await expect(column.getByRole("listitem")).toHaveCount(8);
    // The phone button is not shown at this width.
    await expect(page.getByRole("button", { name: "All ingredients" })).toBeHidden();

    // Step 2 uses the eggs (seeded text: "Scramble the eggs"): they are marked.
    await page.getByRole("button", { name: /Next step/ }).click();
    await expect(
      column.getByRole("listitem").filter({ hasText: "used in this step" }),
    ).not.toHaveCount(0);
  });

  test("cook mode without a servings parameter shows the recipe's own amounts", async ({
    page,
  }) => {
    await openRecipePage(page, TITLE);
    await page.getByRole("link", { name: "Cook mode" }).click();
    await expect(page.getByRole("complementary", { name: "All ingredients" }).getByText("400 g")).toBeVisible();
  });
});

test.describe("cook mode on a phone", () => {
  test.use(PHONE);

  test("All ingredients opens the full scaled list as a sheet", async ({ page }) => {
    await openRecipePage(page, TITLE);
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("button", { name: "More servings" }).click();
    await page.getByRole("link", { name: "Cook mode" }).click();
    await expect(page).toHaveURL(/\/cook\?servings=6$/);

    // No side column at this width.
    await expect(page.getByRole("complementary", { name: "All ingredients" })).toBeHidden();

    const opener = page.getByRole("button", { name: "All ingredients" });
    await opener.click();

    const sheet = page.getByRole("dialog", { name: "All ingredients" });
    await expect(sheet.getByText("600 g")).toBeVisible();
    await expect(sheet.getByText("cooked rice")).toBeVisible();
    await expect(sheet.getByRole("listitem")).toHaveCount(8);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
  });
});

test.describe("timers", () => {
  test("a running timer is still there after leaving cook mode and coming back", async ({
    page,
  }) => {
    await openRecipePage(page, TITLE);
    await page.getByRole("link", { name: "Cook mode" }).click();

    await page.getByRole("button", { name: /Next step/ }).click();
    await page.getByRole("button", { name: "Start 2 min timer" }).click();
    await expect(page.getByText("Step 2", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "‹ Recipe" }).click();
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    await page.getByRole("link", { name: "Cook mode" }).click();

    await expect(page.getByText("Step 2", { exact: true })).toBeVisible();
    await expect(page.getByText(/^0[01]:\d\d$/)).toBeVisible();
  });
});
