import { expect, test, type Page } from "@playwright/test";

/**
 * Importing a recipe from a URL. /recipes/parse-url is mocked in the browser
 * with page.route, so no test fetches a real page or depends on the parser.
 */

const API_ORIGIN = "http://localhost:8000";
const CORS = { "access-control-allow-origin": "*" };

const HEURISTIC_MESSAGE =
  "This page has no recipe data, so this is a best guess at the ingredients and steps. Check every line before saving.";

function parsed(title: string, source: "structured" | "heuristic" = "structured") {
  return {
    title,
    source,
    ingredients: [
      { name: "flour", quantity: "2", measurement_type: "cups" },
      { name: "water", quantity: "1", measurement_type: "cup" },
    ],
    instructions: [
      { step_number: 1, text: "Mix the flour and water." },
      { step_number: 2, text: "Bake it." },
    ],
    servings: 4,
    total_time: 30,
    is_shareable: false,
    recipe_tags: [],
  };
}

/**
 * Answer POST /recipes/parse-url with `reply(callNumber)`. Other methods
 * (the CORS preflight) fall through to the real backend.
 */
async function mockParseUrl(
  page: Page,
  reply: (call: number) => { status: number; body: unknown },
) {
  let calls = 0;
  await page.route(
    (url) => url.origin === API_ORIGIN && url.pathname === "/recipes/parse-url",
    (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      calls += 1;
      const { status, body } = reply(calls);
      return route.fulfill({
        status,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    },
  );
}

async function importUrl(page: Page, url: string) {
  await page.getByLabel("Recipe URL").fill(url);
  await page.getByRole("button", { name: "Import", exact: true }).click();
}

test.describe("import result states", () => {
  test("a page with recipe data shows the normal success message", async ({ page }) => {
    await mockParseUrl(page, () => ({ status: 200, body: parsed("Flatbread") }));
    await page.goto("/recipes/new");

    await importUrl(page, "https://example.com/flatbread");

    await expect(
      page.getByText("Imported 2 ingredients and 2 steps · check the quantities below"),
    ).toBeVisible();
    await expect(page.getByText(HEURISTIC_MESSAGE)).toHaveCount(0);
    await expect(page.getByLabel("Recipe title")).toHaveValue("Flatbread");
  });

  test("a page with no recipe data says it is a best guess", async ({ page }) => {
    await mockParseUrl(page, () => ({
      status: 200,
      body: parsed("Some Article", "heuristic"),
    }));
    await page.goto("/recipes/new");

    await importUrl(page, "https://example.com/article");

    await expect(page.getByText(HEURISTIC_MESSAGE)).toBeVisible();
    await expect(page.getByText(/^✓ Imported/)).toHaveCount(0);
    // The guess still fills the form so it can be corrected.
    await expect(page.getByLabel("Recipe title")).toHaveValue("Some Article");
  });

  test("a failure shows the backend's message", async ({ page }) => {
    await mockParseUrl(page, () => ({
      status: 422,
      body: { detail: "That page doesn't look like it has a recipe on it." },
    }));
    await page.goto("/recipes/new");

    await importUrl(page, "https://example.com/nothing");

    await expect(
      page.getByText("That page doesn't look like it has a recipe on it."),
    ).toBeVisible();
    await expect(page.getByText(/^✓ Imported/)).toHaveCount(0);
  });
});

test.describe("importing over what is already there", () => {
  test("a second import asks before it replaces the form", async ({ page }) => {
    await mockParseUrl(page, (call) => ({
      status: 200,
      body: parsed(call === 1 ? "First Loaf" : "Second Loaf"),
    }));
    await page.goto("/recipes/new");

    // The form is empty, so the first import does not ask.
    await importUrl(page, "https://example.com/first");
    await expect(page.getByLabel("Recipe title")).toHaveValue("First Loaf");

    await importUrl(page, "https://example.com/second");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(page.getByLabel("Recipe title")).toHaveValue("First Loaf");

    await page.getByRole("button", { name: "Keep mine" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByLabel("Recipe title")).toHaveValue("First Loaf");

    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await expect(page.getByLabel("Recipe title")).toHaveValue("Second Loaf");
  });

  test("the edit form keeps the import card closed until asked", async ({ page }) => {
    await mockParseUrl(page, () => ({ status: 200, body: parsed("Replaced Dish") }));
    await page.goto("/recipes");
    await page.getByLabel("Filter recipes").fill("Creamy");
    await page.locator("button.index-row").first().click();
    await page.getByRole("link", { name: /Open full recipe|Open recipe/ }).first().click();
    await page.getByRole("link", { name: "Edit" }).click();

    await expect(page.getByLabel("Recipe title")).not.toHaveValue("");
    await expect(page.getByLabel("Recipe URL")).toHaveCount(0);

    await page.getByRole("button", { name: "Replace from a URL" }).click();
    await importUrl(page, "https://example.com/other");
    await expect(page.getByRole("alertdialog")).toBeVisible();
  });
});

test.describe("saving a new recipe", () => {
  test("opens the recipe's own page, not the list", async ({ page }) => {
    const title = `E2E Import Loaf ${Date.now()}`;
    await mockParseUrl(page, () => ({ status: 200, body: parsed(title) }));
    await page.goto("/recipes/new");
    await importUrl(page, "https://example.com/loaf");
    await expect(page.getByLabel("Recipe title")).toHaveValue(title);

    await page.getByRole("button", { name: "Save recipe" }).click();

    await expect(page).toHaveURL(/\/recipes\/[^/]+$/);
    await expect(page).not.toHaveURL(/\/recipes\/new/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  });
});

test.describe("empty cookbook", () => {
  test("has a URL box that starts the import, and a way to type one in", async ({
    page,
  }) => {
    // The shared backend is seeded, so the list request is answered with [].
    await page.route(
      (url) => url.origin === API_ORIGIN && url.pathname === "/recipes",
      (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              status: 200,
              headers: CORS,
              contentType: "application/json",
              body: "[]",
            })
          : route.fallback(),
    );
    await mockParseUrl(page, () => ({ status: 200, body: parsed("From The Box") }));

    await page.goto("/recipes");

    await expect(page.getByText("Your cookbook is empty")).toBeVisible();
    await expect(page.getByText("Select a recipe to preview it.")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "or type one in yourself" })).toHaveAttribute(
      "href",
      "/recipes/new",
    );

    await page.getByLabel("Recipe URL").fill("https://example.com/from-the-box");
    await page.getByRole("button", { name: "Import", exact: true }).click();

    await expect(page).toHaveURL(/\/recipes\/new\?import=1&url=/);
    await expect(page.getByLabel("Recipe title")).toHaveValue("From The Box");
    await expect(page.getByLabel("Recipe URL")).toHaveValue(
      "https://example.com/from-the-box",
    );
  });
});

test.describe("phone width", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the header shows every nav link and an import entry", async ({ page }) => {
    await page.goto("/recipes");

    const shopping = page.getByRole("link", { name: "Shopping list" });
    const box = await shopping.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);

    await page.getByRole("link", { name: "Import", exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/new\?import=1$/);
  });

  test("the import card comes before the editor", async ({ page }) => {
    await page.goto("/recipes/new");
    const urlBox = await page.getByLabel("Recipe URL").boundingBox();
    const titleBox = await page.getByLabel("Recipe title").boundingBox();
    expect(urlBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(urlBox!.y).toBeLessThan(titleBox!.y);
  });
});
