import { expect, test, type Page } from "@playwright/test";

/**
 * The shopping list and the last opened recipe can still be read when the
 * connection drops, and ticks made offline are sent when it returns. The app
 * itself is not cached, so these tests move around inside the loaded app
 * (client-side navigation) and never reload while offline.
 */

const API_ORIGIN = "http://localhost:8000";

const CONFLICT_MESSAGE =
  "This week was changed in another tab or device. Your last changes here were not saved.";

const isApi = (path: string) => (url: URL) =>
  url.origin === API_ORIGIN && url.pathname === path;

const listRows = (page: Page) =>
  page.locator("label").filter({ has: page.locator('input[type="checkbox"]') });

/** Text of the first row that is not ticked yet, and its index. */
async function firstUnticked(page: Page): Promise<{ text: string; index: number }> {
  const rows = listRows(page);
  for (let i = 0; i < (await rows.count()); i++) {
    if (!(await rows.nth(i).locator("input").isChecked())) {
      return { text: (await rows.nth(i).innerText()).split("\n")[0].trim(), index: i };
    }
  }
  throw new Error("expected an unticked row");
}

/**
 * Requests to the API fail while `state.offline` is set, whatever a route
 * handler would otherwise do with them, so a mocked answer cannot reach the
 * page while the connection is meant to be down.
 */
async function failWhileOffline(page: Page, state: { offline: boolean }) {
  await page.route(
    (url) => url.origin === API_ORIGIN,
    (route) =>
      state.offline ? route.abort("internetdisconnected") : route.fallback(),
  );
}

/** Leave the list and come back without reloading the page. */
async function leaveAndReturn(page: Page) {
  await page.getByRole("link", { name: /Back to meal plan/ }).click();
  await expect(page).toHaveURL(/\/meal-plan/);
  await page.goBack();
  await expect(page).toHaveURL(/\/shopping-list/);
}

test.describe("offline", () => {
  test("the shopping list shows the stored copy with a notice when the connection is down", async ({
    page,
    context,
  }) => {
    await page.goto("/shopping-list");
    await listRows(page).first().waitFor();
    const { text } = await firstUnticked(page);

    await context.setOffline(true);
    await leaveAndReturn(page);

    await expect(page.getByText(/You're offline\. This is the list as of/)).toBeVisible();
    await expect(page.getByText("Ticks are saved when you're back online.")).toBeVisible();
    await expect(page.getByText("We couldn't load your shopping list.")).toHaveCount(0);
    await expect(listRows(page).filter({ hasText: text }).first()).toBeVisible();

    await context.setOffline(false);
  });

  test("a tick made offline is kept, then sent with the stored version when the connection returns", async ({
    page,
    context,
  }) => {
    const state = { offline: false };
    await failWhileOffline(page, state);
    let loadedVersion: number | undefined;
    await page.route(isApi("/shopping-list/generate"), async (route) => {
      const response = await route.fetch();
      loadedVersion = (await response.json()).version;
      await route.fulfill({ response });
    });
    const puts: { version: number | undefined; checked: number }[] = [];
    await page.route(isApi("/shopping-list"), (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const body = route.request().postDataJSON() as {
        version?: number;
        items: { checked: boolean }[];
      };
      puts.push({
        version: body.version,
        checked: body.items.filter((i) => i.checked).length,
      });
      return route.continue();
    });

    await page.goto("/shopping-list");
    await listRows(page).first().waitFor();
    expect(loadedVersion).toBeGreaterThan(0);

    await context.setOffline(true);
    state.offline = true;
    await leaveAndReturn(page);
    await expect(page.getByText(/You're offline\./)).toBeVisible();

    const { text } = await firstUnticked(page);
    const row = () => listRows(page).filter({ hasText: text }).first();
    await row().locator("input").check();

    await expect(page.getByText("1 change is not saved yet")).toBeVisible();
    await expect(row().locator("input")).toBeChecked();
    expect(puts).toHaveLength(0);

    state.offline = false;
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect(page.getByText(/not saved yet/)).toHaveCount(0);
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
    expect(puts.length).toBeGreaterThan(0);
    // Sent on the version the stored list was taken at, not on a newer one.
    expect(puts[0].version).toBe(loadedVersion);
    await expect(row().locator("input")).toBeChecked();
  });

  test("a tick made offline is refused, not forced, when the week changed on another device", async ({
    page,
    context,
  }) => {
    const state = { offline: false };
    await failWhileOffline(page, state);
    let puts = 0;
    await page.route(isApi("/shopping-list"), (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      puts += 1;
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          detail:
            "This week was changed in another tab or device. Reload to see the latest.",
        }),
      });
    });

    await page.goto("/shopping-list");
    await listRows(page).first().waitFor();

    await context.setOffline(true);
    state.offline = true;
    await leaveAndReturn(page);
    await expect(page.getByText(/You're offline\./)).toBeVisible();

    const { text } = await firstUnticked(page);
    await listRows(page).filter({ hasText: text }).first().locator("input").check();
    await expect(page.getByText("1 change is not saved yet")).toBeVisible();

    state.offline = false;
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect(page.getByText(CONFLICT_MESSAGE)).toBeVisible();
    await page.waitForTimeout(600);
    expect(puts).toBe(1);
  });

  test("a server error shows the load error, not the stored copy", async ({ page }) => {
    await page.goto("/shopping-list");
    await listRows(page).first().waitFor();

    await page.route(isApi("/shopping-list/generate"), (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Something went wrong." }),
      }),
    );
    await page.reload();

    await expect(
      page.getByText(
        "We couldn't load your shopping list. Check your connection and try again.",
      ),
    ).toBeVisible();
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
  });

  test("the last opened recipe shows the stored copy with a notice when the connection is down", async ({
    page,
    context,
  }) => {
    await page.goto("/recipes");
    await page.locator("button.index-row").first().waitFor();
    await page.locator("button.index-row").first().click();
    await page
      .getByRole("link", { name: /Open full recipe|Open recipe/ })
      .first()
      .click();
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    const title = (await heading.innerText()).trim();

    await context.setOffline(true);
    await page.getByRole("link", { name: /Back to recipes/ }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await page.goBack();

    await expect(page.getByText(/You're offline\. This is the recipe as of/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText("We couldn't load this recipe.")).toHaveCount(0);

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});
