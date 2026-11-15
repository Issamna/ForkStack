import { expect, test, type Page } from "@playwright/test";

/**
 * The recipes filter (titles, tags, ingredients) and importing a ForkStack
 * export. Titles, ingredients and tags carry a per-run suffix so the tests do
 * not collide with the seeded cookbook or with each other.
 */

const run = Date.now().toString(36);

/** One recipe as the Account page's export writes it, extra fields included. */
function exported(title: string, ingredient: string, tag: string) {
  return {
    recipe_id: `old-${title}`,
    owner_id: "someone_else",
    title,
    ingredients: [
      {
        name: ingredient,
        quantity: "2",
        measurement_type: "cups",
        amount: 2,
        amount_max: null,
        unit: "cup",
      },
    ],
    instructions: [{ step_number: 1, text: "Cook it.", ingredients: [0] }],
    is_shareable: true,
    import_source_url: "https://example.com/recipe",
    recipe_tags: [tag],
    servings: 4,
    total_time: 30,
    image_key: "recipes/someone_else/old.jpg",
    saved: false,
  };
}

async function openImport(page: Page) {
  await page.goto("/account");
  await page.getByRole("button", { name: "Data & export" }).click();
  await expect(
    page.getByRole("heading", { name: "Import recipes from a ForkStack export" }),
  ).toBeVisible();
}

async function chooseFile(page: Page, name: string, content: string) {
  await page.getByLabel("ForkStack export file").setInputFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from(content),
  });
}

test.describe("import a ForkStack export", () => {
  test("adds the recipes, private, without ids or photo fields", async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (req.method() === "POST" && url.pathname === "/recipes") {
        sent.push(req.postDataJSON());
      }
    });

    const a = `Imported soup ${run}`;
    const b = `Imported stew ${run}`;
    await openImport(page);
    await chooseFile(
      page,
      "forkstack-recipes.json",
      JSON.stringify([
        exported(a, `import-beans-${run}`, "soup"),
        exported(b, `import-lentils-${run}`, "stew"),
      ]),
    );

    await expect(page.getByRole("status")).toHaveText("Imported 2 recipes");

    expect(sent).toHaveLength(2);
    for (const body of sent) {
      expect(body.is_shareable).toBe(false);
      for (const key of ["recipe_id", "owner_id", "image_key", "image_url", "saved"]) {
        expect(body).not.toHaveProperty(key);
      }
    }

    await page.goto("/recipes");
    await expect(page.locator("button.index-row", { hasText: a }).first()).toBeVisible();
    await expect(page.locator("button.index-row", { hasText: b }).first()).toBeVisible();
  });

  test("a file that is not an export shows an error and adds nothing", async ({ page }) => {
    let created = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/recipes") {
        created++;
      }
    });

    await openImport(page);
    await chooseFile(page, "notes.json", JSON.stringify({ hello: "world" }));
    await expect(page.getByRole("alert")).toContainText("not a ForkStack export");

    await chooseFile(page, "broken.json", "this is not json");
    await expect(page.getByRole("alert")).toContainText("not a ForkStack export");

    expect(created).toBe(0);
  });
});

test.describe("recipe filter", () => {
  test("finds a recipe by an ingredient and by a tag", async ({ page }) => {
    const title = `Weeknight dish ${run}`;
    const ingredient = `chickpeas-${run}`;
    const tag = `meatless-${run}`;

    await openImport(page);
    await chooseFile(
      page,
      "one.json",
      JSON.stringify([exported(title, ingredient, tag)]),
    );
    await expect(page.getByRole("status")).toHaveText("Imported 1 recipe");

    await page.goto("/recipes");
    const filter = page.getByLabel("Filter recipes");
    const row = page.locator("button.index-row", { hasText: title });

    await filter.fill(ingredient);
    await expect(row.first()).toBeVisible();
    await expect(row.first()).toContainText(`Ingredient: ${ingredient}`);

    await filter.fill(tag);
    await expect(row.first()).toBeVisible();
    await expect(row.first()).toContainText(`Tag: ${tag}`);

    // Every word has to match somewhere: title plus ingredient.
    await filter.fill(`weeknight ${ingredient}`);
    await expect(row.first()).toBeVisible();

    await filter.fill(`${ingredient} nonexistentword`);
    await expect(row).toHaveCount(0);

    // A title match carries no explanation line.
    await filter.fill(`weeknight dish ${run}`);
    await expect(row.first()).toBeVisible();
    await expect(row.first()).not.toContainText("Ingredient:");
    await expect(row.first()).not.toContainText("Tag:");
  });
});
