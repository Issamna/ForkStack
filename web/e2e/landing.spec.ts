import { expect, test } from "@playwright/test";
import { sampleRecipe } from "../src/sample/recipe";

// Mock auth is signed in unless this key is set before the app loads.
const SIGNED_OUT_KEY = "forkstack.mockSignedOut";

test.describe("landing page, signed out", () => {
  test.beforeEach(async ({ page }) => {
    // Runs before every navigation, so set it only once.
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem("signed-out-set")) {
        sessionStorage.setItem("signed-out-set", "1");
        localStorage.setItem(key, "1");
      }
    }, SIGNED_OUT_KEY);
  });

  test("the hero has the eyebrow, the headline and both buttons", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("A simple recipe book", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Save recipes from any site, plan your week, and shop from one list.",
    );
    const sample = page.getByRole("link", { name: "See a sample recipe" });
    await expect(sample).toBeVisible();
    // Check the target without following it.
    await expect(sample).toHaveAttribute("href", /\/sample$/);
    await expect(page.getByRole("button", { name: "Start free" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" }).first()).toBeVisible();
  });

  test("there is no claim line under the buttons", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/It is free|has no ads|Free, and private/)).toHaveCount(0);
    await expect(page.getByText("Start your recipe book")).toHaveCount(0);
  });

  test("the before-and-after shows both columns with the sample recipe", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("A recipe blog", { exact: true })).toBeVisible();
    await expect(
      page.getByText("The same recipe in ForkStack", { exact: true }),
    ).toBeVisible();

    const blog = page.getByTestId("blog-column");
    await expect(blog.getByText("Advertisement").first()).toBeVisible();
    await expect(blog.getByText("Get new recipes in your inbox")).toBeVisible();
    await expect(blog.getByRole("heading", { name: sampleRecipe.title })).toHaveCount(1);

    const app = page.getByTestId("forkstack-column");
    await expect(app.getByRole("heading", { name: sampleRecipe.title })).toBeVisible();
    await expect(app.getByText(sampleRecipe.instructions[0].text)).toBeVisible();

    // The blog is height-capped so it does not run for screens.
    const box = await blog.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(640);
  });

  test("the footer says who runs it and links to the privacy page", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByText("A personal project.")).toBeVisible();
    await expect(
      footer.getByText(
        "Signed-in users can reach the owner through Report a problem on the Account page.",
      ),
    ).toBeVisible();
    await expect(footer.getByRole("link", { name: "Browse public recipes" })).toHaveAttribute(
      "href",
      /\/discover$/,
    );
    await footer.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("the privacy page loads without an account", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page.getByText(/us-east-1/)).toBeVisible();
    await expect(page.getByText(/search engines may list it/)).toBeVisible();
    await page.getByRole("link", { name: /Back to ForkStack/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("account page, signed in", () => {
  test("the delete note names what goes and what stays", async ({ page }) => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Data & export" }).click();
    await expect(
      page.getByText(/deletes your recipes, their photos, your meal plans/),
    ).toBeVisible();
    await expect(
      page.getByText(/does not delete your sign-in account/),
    ).toBeVisible();
  });

  test("there is no public-by-default setting", async ({ page }) => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Cooking preferences" }).click();
    await expect(page.getByText("Week starts on")).toBeVisible();
    await expect(page.getByText("New recipes are public")).toHaveCount(0);
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(page.getByText(/Discover/)).toHaveCount(0);
  });
});
