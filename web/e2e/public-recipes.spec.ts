import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Public and private recipes. The seed gives the signed-in mock user three
 * public recipes of their own and two owned by someone else ("Garlic Green
 * Beans" and "Overnight Oats"). Tests that save or copy undo it before they end.
 */

const API = "http://localhost:8000";
// What the mock sign-in accepts as the signed-in user.
const AUTH = { Authorization: "Bearer mock:user_local_dev" };
// Mock auth is signed in unless this key is set before the app loads.
const SIGNED_OUT_KEY = "forkstack.mockSignedOut";

async function signedOut(page: Page) {
  // Runs before every navigation, so set it only once: a mock sign-in clears
  // the key and must not be undone by the next page load.
  await page.addInitScript((key) => {
    if (!sessionStorage.getItem("signed-out-set")) {
      sessionStorage.setItem("signed-out-set", "1");
      localStorage.setItem(key, "1");
    }
  }, SIGNED_OUT_KEY);
}

/** The id of a recipe from the public list, by title. */
async function publicId(request: APIRequestContext, title: string) {
  const res = await request.get(`${API}/public/recipes`);
  const list: { recipe_id: string; title: string }[] = await res.json();
  const found = list.find((r) => r.title === title);
  if (!found) throw new Error(`"${title}" is not in the public list`);
  return found.recipe_id;
}

/** The id of one of the signed-in user's own recipes, by title. */
async function ownId(request: APIRequestContext, title: string) {
  const res = await request.get(`${API}/recipes`, { headers: AUTH });
  const list: { recipe_id: string; title: string; owner_id: string | null }[] =
    await res.json();
  const found = list.find((r) => r.title === title && r.owner_id);
  if (!found) throw new Error(`"${title}" is not one of the user's recipes`);
  return found.recipe_id;
}

test.describe("signed out", () => {
  test.beforeEach(async ({ page }) => {
    await signedOut(page);
  });

  test("the public list shows public recipes and not private ones", async ({
    page,
  }) => {
    await page.goto("/discover");
    await expect(
      page.getByRole("link", { name: /^Garlic Green Beans/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /^Halloumi & Pepper Flatbread/ }),
    ).toBeVisible();
    // Seeded as private.
    await expect(
      page.getByRole("link", { name: /^Chicken Fried Rice/ }),
    ).toHaveCount(0);

    await page.getByLabel("Filter public recipes").fill("beans");
    await expect(page.getByRole("link", { name: /Garlic Green Beans/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Flatbread/ })).toHaveCount(0);

    await page.getByLabel("Filter public recipes").fill("zzzz");
    await expect(page.getByText(/Nothing matches/)).toBeVisible();
  });

  test("a public recipe opens from the list and shows its ingredients", async ({
    page,
  }) => {
    await page.goto("/discover");
    await page.getByRole("link", { name: /^Garlic Green Beans/ }).click();

    await expect(page).toHaveURL(/\/r\/[\w-]+$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Garlic Green Beans" }),
    ).toBeVisible();
    await expect(page.getByText("green beans, trimmed")).toBeVisible();
    await expect(page.getByText("Boil the beans for 4 minutes")).toBeVisible();
    await expect(page).toHaveTitle("Garlic Green Beans · ForkStack");
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

    // Scaling works without an account.
    await page.getByRole("button", { name: "More servings" }).click();
    await expect(page.getByText("625 g")).toBeVisible();
  });

  test("cook mode opens on a public recipe", async ({ page, request }) => {
    const id = await publicId(request, "Garlic Green Beans");
    await page.goto(`/r/${id}`);
    await page.getByRole("link", { name: "Cook mode" }).click();
    await expect(page).toHaveURL(new RegExp(`/r/${id}/cook`));
    await expect(page.getByText(/^Step 1 of 2$/)).toBeVisible();
    await page.getByRole("button", { name: /Next step/ }).click();
    await expect(page.getByText(/^Step 2 of 2$/)).toBeVisible();
    await page.getByRole("link", { name: /Recipe/ }).first().click();
    await expect(page).toHaveURL(new RegExp(`/r/${id}$`));
  });

  test("a private recipe says it isn't public", async ({ page, request }) => {
    const id = await ownId(request, "Chicken Fried Rice");
    for (const path of [`/r/${id}`, `/r/${id}/cook`]) {
      await page.goto(path);
      await expect(
        page.getByText(/This recipe isn.t public, or it no longer exists\./),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Browse public recipes" }),
      ).toHaveAttribute("href", "/discover");
    }
    await page.goto("/r/does-not-exist");
    await expect(
      page.getByText(/This recipe isn.t public, or it no longer exists\./),
    ).toBeVisible();
  });

  test("Save signs in, then saves the recipe", async ({ page, request }) => {
    const id = await publicId(request, "Garlic Green Beans");
    try {
      await page.goto(`/r/${id}`);
      await page.getByRole("button", { name: "Save", exact: true }).click();

      await expect(page.getByText(/Saved to your recipes/)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/r/${id}$`));
      await expect(
        page.getByRole("link", { name: "Open it" }),
      ).toHaveAttribute("href", `/recipes/${id}`);

      const mine = await request.get(`${API}/recipes`, { headers: AUTH });
      const list: { recipe_id: string; saved?: boolean }[] = await mine.json();
      expect(list.some((r) => r.recipe_id === id && r.saved)).toBe(true);
    } finally {
      await request.delete(`${API}/recipes/${id}/save`, { headers: AUTH });
    }
  });

  test("/sample and its cook mode work without an account", async ({ page }) => {
    await page.goto("/sample");
    await expect(
      page.getByRole("heading", { level: 1, name: "Parker House Rolls" }),
    ).toBeVisible();
    await expect(page.getByText("scalded milk")).toBeVisible();
    await expect(page.getByRole("link", { name: "Project Gutenberg" })).toHaveAttribute(
      "href",
      "https://www.gutenberg.org/ebooks/65061",
    );
    await expect(page.getByRole("button", { name: "Start free" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);

    await page.getByRole("link", { name: "Cook mode" }).click();
    await expect(page).toHaveURL(/\/sample\/cook(\?.*)?$/);
    await expect(page.getByText(/^Step 1 of 5$/)).toBeVisible();
    await page.getByRole("link", { name: /Recipe/ }).first().click();
    await expect(page).toHaveURL(/\/sample$/);
  });
});

test.describe("signed in", () => {
  test("saving a public recipe adds it under Saved, and Remove takes it off", async ({
    page,
    request,
  }) => {
    const id = await publicId(request, "Overnight Oats");
    try {
      await page.goto("/discover");
      await expect(page.getByRole("link", { name: "My recipes" })).toBeVisible();
      await page.getByRole("link", { name: /^Overnight Oats/ }).click();
      await expect(page).toHaveURL(new RegExp(`/r/${id}$`));

      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText(/Saved to your recipes/)).toBeVisible();

      await page.goto("/recipes");
      await page.locator("button.index-row").first().waitFor();
      await page.getByRole("button", { name: /^Saved \d+$/ }).click();
      const row = page.locator("button.index-row", { hasText: "Overnight Oats" });
      await expect(row).toBeVisible();
      await expect(row.getByText("Saved", { exact: true })).toBeVisible();

      await page.goto(`/recipes/${id}`);
      // Read-only: no Delete, and the owner is not shown.
      await expect(
        page.getByRole("heading", { level: 1, name: "Overnight Oats" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Add to plan" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Cook mode" })).toBeVisible();

      await page.getByRole("button", { name: "Remove from my recipes" }).click();
      await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();

      await page.goto("/recipes");
      await page.locator("button.index-row").first().waitFor();
      await page.getByRole("button", { name: /^Saved \d+$/ }).click();
      await expect(page.getByText(/You haven.t saved any recipes yet/)).toBeVisible();
    } finally {
      await request.delete(`${API}/recipes/${id}/save`, { headers: AUTH });
    }
  });

  test("editing a saved recipe confirms, then opens the editor on a copy", async ({
    page,
    request,
  }) => {
    const id = await publicId(request, "Overnight Oats");
    let copyId: string | undefined;
    try {
      await request.post(`${API}/recipes/${id}/save`, { headers: AUTH, data: {} });
      await page.goto(`/recipes/${id}`);

      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await expect(
        dialog.getByText(/Editing makes your own copy\. Changes the owner makes later won.t reach it\./),
      ).toBeVisible();

      // Cancel leaves everything as it was.
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/recipes/${id}$`));

      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.getByRole("button", { name: "Make a copy and edit" }).click();

      await expect(page).toHaveURL(/\/recipes\/[\w-]+\/edit$/);
      copyId = page.url().match(/\/recipes\/([\w-]+)\/edit/)?.[1];
      expect(copyId).toBeTruthy();
      expect(copyId).not.toBe(id);
      await expect(page.getByLabel("Recipe title")).toHaveValue("Overnight Oats");

      // The copy is the user's own and the saved pointer is gone.
      const mine = await request.get(`${API}/recipes`, { headers: AUTH });
      const list: { recipe_id: string; owner_id: string | null; saved?: boolean }[] =
        await mine.json();
      expect(list.find((r) => r.recipe_id === copyId)?.owner_id).toBe("user_local_dev");
      expect(list.some((r) => r.recipe_id === id)).toBe(false);
    } finally {
      await request.delete(`${API}/recipes/${id}/save`, { headers: AUTH });
      if (copyId) await request.delete(`${API}/recipes/${copyId}`, { headers: AUTH });
    }
  });

  test("the Saved list's heading and filter match the one saved recipe", async ({
    page,
    request,
  }) => {
    const id = await publicId(request, "Overnight Oats");
    try {
      await request.post(`${API}/recipes/${id}/save`, { headers: AUTH, data: {} });
      await page.goto("/recipes");
      await page.locator("button.index-row").first().waitFor();

      await page.getByRole("button", { name: /^Saved \d+$/ }).click();
      await expect(
        page.getByRole("heading", { name: "Saved recipes · 1" }),
      ).toBeVisible();
      await expect(page.getByLabel("Filter recipes")).toHaveAttribute(
        "placeholder",
        "Filter 1 recipe",
      );
      await expect(page.locator("button.index-row")).toHaveCount(1);

      // The other chips and the filter box keep label and count in step.
      await page.getByRole("button", { name: /^Public \d+$/ }).click();
      await expect(
        page.getByRole("heading", { name: /^Public recipes · \d+$/ }),
      ).toBeVisible();
      await page.getByRole("button", { name: /^Mine \d+$/ }).click();
      await expect(
        page.getByRole("heading", { name: /^All recipes · \d+$/ }),
      ).toBeVisible();
      await page.getByLabel("Filter recipes").fill("chicken fried");
      await expect(
        page.getByRole("heading", { name: "All recipes · 1" }),
      ).toBeVisible();
    } finally {
      await request.delete(`${API}/recipes/${id}/save`, { headers: AUTH });
    }
  });

  test("editing someone else's recipe shows a message, not the editor", async ({
    page,
    request,
  }) => {
    const id = await publicId(request, "Overnight Oats");
    await page.goto(`/recipes/${id}/edit`);
    await expect(
      page.getByText(/This is someone else.s recipe\. To change it, open it/),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Open recipe" })).toHaveAttribute(
      "href",
      `/recipes/${id}`,
    );
    await expect(page.getByRole("button", { name: "Save recipe" })).toHaveCount(0);
    await expect(page.getByLabel("Recipe title")).toHaveCount(0);
  });

  test("the owner sees the public link with Copy on a public recipe", async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const id = await ownId(request, "Halloumi & Pepper Flatbread");
    await page.goto(`/recipes/${id}`);

    const link = page.getByLabel("Public link");
    await expect(link).toHaveValue(new RegExp(`/r/${id}$`));
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await link.inputValue(),
    );

    // A private recipe has no public link.
    const privateId = await ownId(request, "Chicken Fried Rice");
    await page.goto(`/recipes/${privateId}`);
    await expect(page.getByLabel("Public link")).toHaveCount(0);

    // Signed in as the owner, the public page offers the app copy instead of Save.
    await page.goto(`/r/${id}`);
    await expect(
      page.getByRole("link", { name: "Open in my recipes" }),
    ).toHaveAttribute("href", `/recipes/${id}`);
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  });

  test("the recipe form says what Public and Private mean", async ({ page }) => {
    await page.goto("/recipes/new");
    const toggle = page.getByRole("switch");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Private", { exact: true })).toBeVisible();
    await expect(page.getByText("only you")).toBeVisible();

    await toggle.click();
    await expect(page.getByText("Public", { exact: true })).toBeVisible();
    await expect(
      page.getByText("anyone can see it, without an account"),
    ).toBeVisible();
    await expect(page.getByText(/Discover/)).toHaveCount(0);
  });

  test("the recipes list has Mine, Public and Saved, and no Discover tab", async ({
    page,
  }) => {
    await page.goto("/recipes");
    await page.locator("button.index-row").first().waitFor();
    await expect(page.getByRole("button", { name: /^Mine \d+$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Public \d+$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Saved \d+$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Discover" })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Browse public recipes" }),
    ).toHaveAttribute("href", "/discover");
  });
});
