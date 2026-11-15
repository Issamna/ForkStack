import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * The ways into the importer besides typing a URL: pasted text, the phone's
 * share sheet, and the bookmarklet. The import routes are mocked in the browser
 * with route(), so no test fetches a real page or depends on the parser.
 */

const API_ORIGIN = "http://localhost:8000";
const CORS = { "access-control-allow-origin": "*" };

function parsed(title: string, source: "structured" | "heuristic" | "text") {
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

/** Answer POST `path` and record each request body. Preflights fall through. */
async function mockPost(
  target: Page | BrowserContext,
  path: string,
  reply: () => { status: number; body: unknown },
) {
  const bodies: unknown[] = [];
  await target.route(
    (url) => url.origin === API_ORIGIN && url.pathname === path,
    (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      bodies.push(route.request().postDataJSON());
      const { status, body } = reply();
      return route.fulfill({
        status,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    },
  );
  return bodies;
}

test.describe("paste the recipe text", () => {
  test("fills the form from the text", async ({ page }) => {
    const bodies = await mockPost(page, "/recipes/parse-text", () => ({
      status: 200,
      body: parsed("Pasted Bread", "text"),
    }));
    await page.goto("/recipes/new");

    await page.getByRole("button", { name: "Paste the recipe text" }).click();
    await page
      .getByLabel("Paste the recipe text")
      .fill("Pasted Bread\n2 cups flour\n1 cup water\nMix. Bake.");
    await page.getByRole("button", { name: "Fill in from text" }).click();

    await expect(page.getByLabel("Recipe title")).toHaveValue("Pasted Bread");
    await expect(
      page.getByText("Read 2 ingredients and 2 steps from the text · check every line"),
    ).toBeVisible();
    expect(bodies).toEqual([
      { text: "Pasted Bread\n2 cups flour\n1 cup water\nMix. Bake." },
    ]);
  });

  test("shows the backend's message when nothing is found", async ({ page }) => {
    await mockPost(page, "/recipes/parse-text", () => ({
      status: 422,
      body: { detail: "Couldn't find ingredients or steps in that text." },
    }));
    await page.goto("/recipes/new");

    await page.getByRole("button", { name: "Paste the recipe text" }).click();
    await page.getByLabel("Paste the recipe text").fill("hello there");
    await page.getByRole("button", { name: "Fill in from text" }).click();

    await expect(
      page.getByText("Couldn't find ingredients or steps in that text."),
    ).toBeVisible();
    await expect(page.getByText(/^✓/)).toHaveCount(0);
  });

  test("asks before replacing what is already in the form", async ({ page }) => {
    await mockPost(page, "/recipes/parse-text", () => ({
      status: 200,
      body: parsed("From Text", "text"),
    }));
    await page.goto("/recipes/new");
    await page.getByLabel("Recipe title").fill("My own recipe");

    await page.getByRole("button", { name: "Paste the recipe text" }).click();
    await page.getByLabel("Paste the recipe text").fill("2 cups flour");
    await page.getByRole("button", { name: "Fill in from text" }).click();

    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(page.getByLabel("Recipe title")).toHaveValue("My own recipe");

    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await expect(page.getByLabel("Recipe title")).toHaveValue("From Text");
  });
});

test.describe("a blocked or empty import", () => {
  test("offers the bookmarklet and pasting the text", async ({ page }) => {
    await mockPost(page, "/recipes/parse-url", () => ({
      status: 422,
      body: { detail: "That site blocked the request." },
    }));
    await page.goto("/recipes/new");
    await page.getByLabel("Recipe URL").fill("https://example.com/blocked");
    await page.getByRole("button", { name: "Import", exact: true }).click();

    await expect(page.getByText("That site blocked the request.")).toBeVisible();
    await expect(
      page.getByText(
        "Drag this to your bookmarks bar. On a recipe page that won’t import, click it.",
      ),
    ).toBeVisible();

    // The link carries the bookmarklet, and sends the page only to this origin.
    const href = await page
      .getByRole("link", { name: "Import to ForkStack" })
      .getAttribute("href");
    expect(href).toMatch(/^javascript:/);
    const code = decodeURI(href!.slice("javascript:".length));
    expect(code).toContain(`window.open("http://localhost:5173/import/browser")`);
    expect(code).toContain(`html:document.documentElement.outerHTML},o)`);
    expect(code).toContain(`var o="http://localhost:5173"`);

    await expect(page.getByLabel("Paste the recipe text")).toHaveCount(0);
    await page.getByRole("button", { name: "Paste the recipe text" }).click();
    await expect(page.getByLabel("Paste the recipe text")).toBeVisible();
  });

  test("the account page has the bookmarklet too", async ({ page }) => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Data & export" }).click();
    await expect(
      page.getByText("Drag this to your bookmarks bar.", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Import to ForkStack" }),
    ).toHaveAttribute("href", /^javascript:/);
  });
});

test.describe("share target", () => {
  test("starts an import from a URL inside the shared text", async ({ page }) => {
    const bodies = await mockPost(page, "/recipes/parse-url", () => ({
      status: 200,
      body: parsed("Shared Pasta", "structured"),
    }));
    const text = encodeURIComponent(
      "Great weeknight pasta https://example.com/pasta?id=7.",
    );
    await page.goto(`/recipes/new?import=1&title=Pasta&text=${text}&url=`);

    await expect(page.getByLabel("Recipe title")).toHaveValue("Shared Pasta");
    await expect(page.getByLabel("Recipe URL")).toHaveValue(
      "https://example.com/pasta?id=7",
    );
    expect(bodies).toEqual([{ url: "https://example.com/pasta?id=7" }]);
  });

  test("prefers the url parameter when it is set", async ({ page }) => {
    const bodies = await mockPost(page, "/recipes/parse-url", () => ({
      status: 200,
      body: parsed("Shared Soup", "structured"),
    }));
    await page.goto(
      "/recipes/new?import=1&url=https%3A%2F%2Fexample.com%2Fsoup&text=see%20https%3A%2F%2Fother.example%2F",
    );

    await expect(page.getByLabel("Recipe title")).toHaveValue("Shared Soup");
    expect(bodies).toEqual([{ url: "https://example.com/soup" }]);
  });

  test("the manifest points at the new-recipe page relative to its base", async ({
    request,
  }) => {
    const res = await request.get("/manifest.webmanifest");
    const manifest = await res.json();
    expect(manifest.share_target).toEqual({
      action: "recipes/new?import=1",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    });
  });
});

test.describe("bookmarklet page", () => {
  const PAGE_URL = "https://example.com/recipe-page";
  const PAGE_HTML = "<html><body><h1>Blocked recipe</h1></body></html>";

  /** Open the import page from a ForkStack page, so it has an opener. */
  async function openFromOpener(page: Page) {
    await page.goto("/recipes");
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.evaluate(() => {
        (window as unknown as { w: Window | null }).w =
          window.open("/import/browser");
      }),
    ]);
    await expect(popup.getByText("Waiting for the recipe page")).toBeVisible();
    return popup;
  }

  function send(page: Page, message: unknown) {
    return page.evaluate(
      (m) =>
        (window as unknown as { w: Window }).w.postMessage(m, window.location.origin),
      message,
    );
  }

  test("without an opener it explains how to use the bookmark", async ({ page }) => {
    await page.goto("/import/browser");
    await expect(page.getByText("Open it from the bookmark")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Import to ForkStack" }),
    ).toHaveAttribute("href", /^javascript:/);
  });

  test("ignores other messages, then fills the form from a page message", async ({
    page,
  }) => {
    const bodies = await mockPost(page.context(), "/recipes/parse-html", () => ({
      status: 200,
      body: parsed("Blocked Loaf", "structured"),
    }));
    const popup = await openFromOpener(page);

    // From the popup itself, not from the window that opened it.
    await popup.evaluate(
      ([url, html]) =>
        window.postMessage({ type: "forkstack-page", url, html }, "*"),
      [PAGE_URL, PAGE_HTML],
    );
    // From the opener, but the wrong type or the wrong shape.
    await send(page, { type: "something-else", url: PAGE_URL, html: PAGE_HTML });
    await send(page, { type: "forkstack-page", url: 7, html: PAGE_HTML });
    await send(page, "forkstack-page");

    await expect(popup.getByText("Waiting for the recipe page")).toBeVisible();
    expect(bodies).toEqual([]);

    await send(page, { type: "forkstack-page", url: PAGE_URL, html: PAGE_HTML });

    await expect(popup).toHaveURL(/\/recipes\/new$/);
    await expect(popup.getByLabel("Recipe title")).toHaveValue("Blocked Loaf");
    await expect(popup.getByLabel("Recipe URL")).toHaveValue(PAGE_URL);
    await expect(
      popup.getByText("Imported 2 ingredients and 2 steps · check the quantities below"),
    ).toBeVisible();
    expect(bodies).toEqual([{ url: PAGE_URL, html: PAGE_HTML }]);
  });

  test("a best-guess result shows the caution on the form", async ({ page }) => {
    await mockPost(page.context(), "/recipes/parse-html", () => ({
      status: 200,
      body: parsed("Some Article", "heuristic"),
    }));
    const popup = await openFromOpener(page);

    await send(page, { type: "forkstack-page", url: PAGE_URL, html: PAGE_HTML });

    await expect(popup.getByLabel("Recipe title")).toHaveValue("Some Article");
    await expect(popup.getByText(/best guess at the ingredients and steps/)).toBeVisible();
  });

  test("a failure says so and points to the paste box", async ({ page }) => {
    await mockPost(page.context(), "/recipes/parse-html", () => ({
      status: 422,
      body: { detail: "That page doesn't look like it has a recipe on it." },
    }));
    const popup = await openFromOpener(page);

    await send(page, { type: "forkstack-page", url: PAGE_URL, html: PAGE_HTML });

    await expect(
      popup.getByText("That page doesn't look like it has a recipe on it."),
    ).toBeVisible();
    await expect(popup.getByRole("link", { name: "Go to the import box" })).toBeVisible();
  });

  test("the bookmarklet's own code completes the handshake", async ({ page }) => {
    // Take the code from the link, as a browser would on a click.
    await page.goto("/account");
    await page.getByRole("button", { name: "Data & export" }).click();
    const href = await page
      .getByRole("link", { name: "Import to ForkStack" })
      .getAttribute("href");
    const code = decodeURI(href!.slice("javascript:".length));

    const bodies = await mockPost(page.context(), "/recipes/parse-html", () => ({
      status: 200,
      body: parsed("Via Bookmarklet", "structured"),
    }));
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.evaluate(code),
    ]);

    await expect(popup.getByLabel("Recipe title")).toHaveValue("Via Bookmarklet");
    // The page that was open when the bookmark was clicked is what was sent.
    expect(bodies).toHaveLength(1);
    const sent = bodies[0] as { url: string; html: string };
    expect(sent.url).toBe("http://localhost:5173/account");
    expect(sent.html).toContain("Import from a site that blocks it");
  });
});
