import { expect, test } from "@playwright/test";

// Mock auth is signed in unless this key is set before the app loads.
const SIGNED_OUT_KEY = "forkstack.mockSignedOut";

test.describe("signed out", () => {
  test.beforeEach(async ({ page }) => {
    // Runs before every navigation, so set it only once: a mock sign-in
    // clears the key and must not be undone by the next page load.
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem("signed-out-set")) {
        sessionStorage.setItem("signed-out-set", "1");
        localStorage.setItem(key, "1");
      }
    }, SIGNED_OUT_KEY);
  });

  test("the landing page shows instead of the recipes list", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("a signed-in page sends a signed-out visitor to the landing page", async ({
    page,
  }) => {
    await page.goto("/recipes");
    await expect(page).toHaveURL(/\/$/);
  });

  test("signing in from the landing page opens the recipes list", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Sign in" }).first().click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.locator("button.index-row").first()).toBeVisible();
  });
});
