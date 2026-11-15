import { expect, test } from "@playwright/test";

/**
 * Saves carry the week's version, so a week changed in another tab is refused
 * with a 409 instead of overwritten. The page therefore sends one request at a
 * time per week, each with the version the previous response gave. Requests
 * are inspected and answered with page.route, so only the browser side is
 * mocked; the backend still produces the real versions.
 */

// The API, not the app: the page itself is also served at /meal-plan.
const API_ORIGIN = "http://localhost:8000";

const CONFLICT_MESSAGE =
  "This week was changed in another tab or device. Your last changes here were not saved.";

const isApi = (path: string) => (url: URL) =>
  url.origin === API_ORIGIN && url.pathname === path;

test.describe("week versions", () => {
  test("two quick ticks are sent one after the other, with the version the first response gave", async ({
    page,
  }) => {
    const puts: { version: number | undefined; checked: number }[] = [];
    const responseVersions: number[] = [];
    let inFlight = 0;
    let mostInFlight = 0;

    await page.route(isApi("/shopping-list"), async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      const body = route.request().postDataJSON() as {
        version?: number;
        items: { checked: boolean }[];
      };
      puts.push({
        version: body.version,
        checked: body.items.filter((i) => i.checked).length,
      });
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      const response = await route.fetch();
      responseVersions.push((await response.json()).version);
      // Hold the answer back so the second tick lands while this is in flight.
      await new Promise((resolve) => setTimeout(resolve, 400));
      inFlight -= 1;
      await route.fulfill({ response });
    });

    await page.goto("/shopping-list");
    const boxes = page.locator('input[type="checkbox"]');
    await boxes.first().waitFor();

    // Two rows that are not ticked yet; the list is shared state.
    const unticked: number[] = [];
    for (let i = 0; i < (await boxes.count()) && unticked.length < 2; i++) {
      if (!(await boxes.nth(i).isChecked())) unticked.push(i);
    }
    expect(unticked, "expected two unticked rows").toHaveLength(2);

    await boxes.nth(unticked[0]).check();
    await boxes.nth(unticked[1]).check();

    await expect.poll(() => puts.length).toBe(2);
    await expect.poll(() => responseVersions.length).toBe(2);

    expect(mostInFlight).toBe(1);
    expect(puts[0].version).toBeGreaterThan(0);
    // The second request used the first one's response, not the version read on load.
    expect(puts[1].version).toBe(responseVersions[0]);
    expect(responseVersions[1]).toBeGreaterThan(responseVersions[0]);
    // It carries both ticks.
    expect(puts[1].checked).toBe(puts[0].checked + 1);
    await expect(page.getByText(/not saved yet/)).toHaveCount(0);
    await expect(page.getByText(CONFLICT_MESSAGE)).toHaveCount(0);
  });

  test("a shopping-list save refused with 409 says so, is not retried, and Reload brings back the server's list", async ({
    page,
  }) => {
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
    const labels = page
      .locator("label")
      .filter({ has: page.locator('input[type="checkbox"]') });
    await labels.first().waitFor();

    let target = -1;
    for (let i = 0; i < (await labels.count()); i++) {
      if (!(await labels.nth(i).locator("input").isChecked())) {
        target = i;
        break;
      }
    }
    expect(target, "expected an unticked row").toBeGreaterThanOrEqual(0);
    const text = (await labels.nth(target).innerText()).split("\n")[0].trim();
    const row = () => page.locator("label").filter({ hasText: text }).first();
    await row().locator("input").check();

    await expect(page.getByText(CONFLICT_MESSAGE)).toBeVisible();
    // It is a conflict, not a network failure: no unsaved count, no Retry now.
    await expect(page.getByText(/not saved yet/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry now" })).toHaveCount(0);
    // The change stays on screen until the user reloads.
    await expect(row().locator("input")).toBeChecked();

    // No automatic retry, including when the browser comes back online.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(600);
    expect(puts).toBe(1);

    await page.getByRole("button", { name: "Reload" }).click();

    await expect(page.getByText(CONFLICT_MESSAGE)).toHaveCount(0);
    // The server never got the tick, so its list shows the row unticked.
    await expect(row().locator("input")).not.toBeChecked();
    expect(puts).toBe(1);
  });

  test("a meal-plan save refused with 409 says so, is not retried, and Reload brings back the server's week", async ({
    page,
  }) => {
    let puts = 0;
    await page.route(isApi("/meal-plan"), (route) => {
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

    await page.goto("/meal-plan?add=1");
    await page.getByRole("button", { name: "Quick item" }).click();
    const label = `Conflict test ${Date.now()}`;
    await page.getByPlaceholder("e.g. Pizza out, School lunch, Leftovers").fill(label);
    await page.getByRole("button", { name: "Add to plan", exact: true }).click();

    await expect(page.getByText(CONFLICT_MESSAGE)).toBeVisible();
    await expect(page.getByText(label).first()).toBeVisible();

    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(600);
    expect(puts).toBe(1);

    await page.getByRole("button", { name: "Reload" }).click();

    await expect(page.getByText(CONFLICT_MESSAGE)).toHaveCount(0);
    await expect(page.getByText(label)).toHaveCount(0);
    expect(puts).toBe(1);
  });
});
