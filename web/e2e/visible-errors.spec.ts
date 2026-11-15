import { expect, test, type Page } from "@playwright/test";

/**
 * A failed request must be visible. Before this, a failed recipe list showed
 * "Your cookbook is empty", and a failed shopping-list tick looked saved and
 * was gone after a reload. The requests are failed in the browser with
 * page.route, so the shared backend and its seeded data are never touched.
 */

// The API, not the app: the page itself is also served at /recipes.
const API_ORIGIN = "http://localhost:8000";

/** Fail (network error) requests to the API's `path` while `state.failing` is set. */
async function failWhile(
  page: Page,
  path: string,
  method: string,
  state: { failing: boolean },
) {
  await page.route(
    (url) => url.origin === API_ORIGIN && url.pathname === path,
    (route) => {
      if (state.failing && route.request().method() === method) {
        return route.abort("failed");
      }
      return route.continue();
    },
  );
}

test.describe("failed loads", () => {
  test("recipe list shows an error with Try again, not an empty cookbook", async ({
    page,
  }) => {
    const state = { failing: true };
    await failWhile(page, "/recipes", "GET", state);

    await page.goto("/recipes");

    await expect(
      page.getByText(
        "We couldn't load your recipes. Check your connection and try again.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Your cookbook is empty")).toHaveCount(0);

    state.failing = false;
    await page.getByRole("button", { name: "Try again" }).click();

    await expect(page.locator("button.index-row").first()).toBeVisible();
    await expect(page.getByText("We couldn't load your recipes.")).toHaveCount(0);
  });
});

test.describe("failed saves", () => {
  /** Tick the first unticked row and return its label text. */
  async function tickFirstUnticked(page: Page): Promise<string> {
    const labels = page
      .locator("label")
      .filter({ has: page.locator('input[type="checkbox"]') });
    await labels.first().waitFor();
    for (let i = 0; i < (await labels.count()); i++) {
      const row = labels.nth(i);
      if (!(await row.locator("input").isChecked())) {
        const text = (await row.innerText()).split("\n")[0].trim();
        await row.locator("input").check();
        return text;
      }
    }
    throw new Error("expected at least one unticked row");
  }

  test("a tick that fails to save stays ticked, says so, and saves on Retry now", async ({
    page,
  }) => {
    const state = { failing: false };
    await failWhile(page, "/shopping-list", "PUT", state);
    await page.goto("/shopping-list");
    await page.locator('input[type="checkbox"]').first().waitFor();

    state.failing = true;
    const text = await tickFirstUnticked(page);

    await expect(page.getByText("1 change is not saved yet")).toBeVisible();
    // The change is kept on screen, not rolled back.
    const row = page.locator("label").filter({ hasText: text }).first();
    await expect(row.locator("input")).toBeChecked();

    // Still failing: the banner stays.
    await page.getByRole("button", { name: "Retry now" }).click();
    await expect(page.getByText("1 change is not saved yet")).toBeVisible();

    state.failing = false;
    await page.getByRole("button", { name: "Retry now" }).click();
    await expect(page.getByText(/not saved yet/)).toHaveCount(0);

    // Saved for real: it survives a reload.
    await page.reload();
    await expect(
      page.locator("label").filter({ hasText: text }).first().locator("input"),
    ).toBeChecked();
  });

  test("unsaved changes are sent again when the browser comes back online", async ({
    page,
  }) => {
    const state = { failing: false };
    await failWhile(page, "/shopping-list", "PUT", state);
    await page.goto("/shopping-list");
    await page.locator('input[type="checkbox"]').first().waitFor();

    state.failing = true;
    await tickFirstUnticked(page);
    await expect(page.getByText("1 change is not saved yet")).toBeVisible();

    state.failing = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText(/not saved yet/)).toHaveCount(0);
  });
});
