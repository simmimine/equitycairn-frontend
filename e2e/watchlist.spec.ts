import { expect, test, type Page } from "@playwright/test";

import {
  COLOR,
  calls,
  expectNoSidewaysScroll,
  expectTestPage,
  isMobile,
  watchConsole,
} from "./helpers";

// Drives the real watchlist page with fake actions (src/app/e2e-watchlist) and
// the real feed against the fake news server (src/app/e2e-feed). Runs in the
// desktop and mobile projects.

async function open(page: Page, query = "") {
  await page.goto(`/e2e-watchlist${query}`);
  await expectTestPage(
    page,
    page.locator("body[data-hydrated=true]"),
    "/e2e-watchlist",
    "E2E_FAKE_WATCHLIST",
  );
  await page.evaluate(() => document.fonts.ready);
}

const field = (page: Page) => page.getByLabel("Add a company or ticker");
const rows = (page: Page) =>
  page.getByRole("list", { name: "Companies" }).getByRole("listitem");
const row = (page: Page, ticker: string) =>
  rows(page).filter({ hasText: ticker });
const counts = (page: Page) => page.getByRole("region", { name: "Following" });
const searchBox = (page: Page) =>
  page.getByRole("searchbox", {
    name: "Search companies, tickers, or stories",
  });

test.describe("watchlist page", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
    await open(page);
  });

  test.afterEach(() => {
    expect(problems).toEqual([]);
  });

  test("shows the starting list and counts", async ({ page }) => {
    await expect(
      page.getByRole("heading", { level: 1, name: "Your watchlist" }),
    ).toBeVisible();
    await expect(rows(page)).toHaveText([/AAPL/, /NVDA/, /ZZZZ/]);
    await expect(counts(page)).toContainText("FOLLOWING · 3");
    await expect(counts(page)).toContainText("PAUSED · 1");
    await expect(
      page.getByRole("switch", { name: "In feed, ZZZZ" }),
    ).toHaveAttribute("aria-checked", "false");
    await expect(row(page, "ZZZZ")).toContainText("Name unavailable");
  });

  test("adds a typed ticker in capitals", async ({ page }) => {
    await field(page).fill("aapl");
    await expect(field(page)).toHaveValue("AAPL");

    await field(page).fill("msft");
    await page.getByRole("button", { name: "+ Add" }).click();
    await expect(row(page, "MSFT")).toBeVisible();
    await expect(counts(page)).toContainText("FOLLOWING · 4");
    await expect(field(page)).toHaveValue("");
    expect(await calls(page)).toEqual([
      { action: "addTicker", args: ["MSFT"] },
    ]);
  });

  test("shows AAPL and adds it once it is not followed", async ({ page }) => {
    await open(page, "?tickers=NVDA");
    await field(page).fill("aapl");
    await field(page).press("Enter");
    await expect(row(page, "AAPL")).toBeVisible();
    await expect(counts(page)).toContainText("FOLLOWING · 2");
    expect(await calls(page)).toEqual([
      { action: "addTicker", args: ["AAPL"] },
    ]);
  });

  test("refuses an invalid ticker", async ({ page }) => {
    await field(page).fill("12$");
    await field(page).press("Enter");
    await expect(
      page.getByText("Tickers are 1–6 letters, like AAPL or BRK.B."),
    ).toBeVisible();
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
    await expect(rows(page)).toHaveCount(3);
    expect(await calls(page)).toEqual([]);
  });

  test("says a duplicate is already followed", async ({ page }) => {
    await field(page).fill("aapl");
    await field(page).press("Enter");
    await expect(
      page.getByText("AAPL is already on your watchlist."),
    ).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    expect(await calls(page)).toEqual([]);
  });

  test("shows the limit message", async ({ page }) => {
    await field(page).fill("limit");
    await field(page).press("Enter");
    await expect(
      page.getByText("Your watchlist is limited to 50 companies."),
    ).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
  });

  test("toggling a company updates the paused count", async ({ page }) => {
    const aapl = page.getByRole("switch", { name: "In feed, AAPL" });
    await expect(aapl).toHaveAttribute("aria-checked", "true");
    await aapl.click();
    await expect(aapl).toHaveAttribute("aria-checked", "false");
    await expect(counts(page)).toContainText("PAUSED · 2");

    await page.getByRole("switch", { name: "In feed, ZZZZ" }).click();
    await expect(counts(page)).toContainText("PAUSED · 1");
    expect(await calls(page)).toEqual([
      { action: "setShowInFeed", args: ["AAPL", false] },
      { action: "setShowInFeed", args: ["ZZZZ", true] },
    ]);
  });

  test("puts a toggle back when the server fails", async ({ page }) => {
    await open(page, "?fail=toggle");
    await page.getByRole("switch", { name: "In feed, AAPL" }).click();
    await expect(
      page.getByText("Couldn't update AAPL. Try again."),
    ).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "In feed, AAPL" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(counts(page)).toContainText("PAUSED · 1");
  });

  test("removes a row", async ({ page }) => {
    await page.getByRole("button", { name: "Remove NVDA" }).click();
    await expect(row(page, "NVDA")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(2);
    await expect(counts(page)).toContainText("FOLLOWING · 2");
    expect(await calls(page)).toEqual([
      { action: "removeTicker", args: ["NVDA"] },
    ]);
  });

  test("filters the rows with the header search", async ({ page }) => {
    // On a phone the search opens from the header's button.
    if (isMobile(page))
      await page.getByRole("button", { name: "Search" }).click();
    await expect(searchBox(page)).toBeVisible();

    await searchBox(page).fill("nvd");
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, "NVDA")).toBeVisible();
    // Counts describe the whole list, not the matches.
    await expect(counts(page)).toContainText("FOLLOWING · 3");

    await searchBox(page).fill("apple");
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, "AAPL")).toBeVisible();

    await searchBox(page).fill("nothing like it");
    await expect(rows(page)).toHaveCount(0);
    await expect(
      page.getByText("No companies match your search."),
    ).toBeVisible();
  });

  test("the Watchlist link is the current page", async ({ page }) => {
    const link = isMobile(page)
      ? page.getByRole("navigation", { name: "Tabs" })
      : page.getByRole("navigation", { name: "Main" });
    await expect(link.getByRole("link", { name: "Watchlist" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test("shows the empty list", async ({ page }) => {
  await open(page, "?tickers=");
  await expect(rows(page)).toHaveCount(0);
  await expect(
    page.getByText("You're not following any companies yet"),
  ).toBeVisible();
  await expect(counts(page)).toContainText("FOLLOWING · 0");
});

for (const scheme of ["light", "dark"] as const) {
  test(`lays out the page in ${scheme}`, async ({ page }, testInfo) => {
    // The boards' widths: 1440 on the desktop project, 390 on the phone one.
    await page.setViewportSize(
      testInfo.project.name === "mobile"
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
    );
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    const mobile = isMobile(page);
    const colors = COLOR[scheme];

    await expect(page.locator("html")).toHaveClass(
      scheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/,
    );
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      colors.page,
    );
    await expect(rows(page).first()).toHaveCSS("background-color", colors.card);
    await expect(rows(page).first()).toHaveCSS(
      "border-top-color",
      colors.border,
    );
    await expectNoSidewaysScroll(page);

    await expect(page.getByRole("navigation", { name: "Tabs" })).toBeVisible({
      visible: mobile,
    });
    await expect(
      page.getByRole("complementary", { name: "Sidebar" }),
    ).toBeVisible({
      visible: !mobile,
    });
    // The side cards are for tablets and up; the suggestions stay on a phone.
    await expect(
      page.getByRole("heading", { name: "How your watchlist works" }),
    ).toBeVisible({ visible: !mobile });
    await expect(
      page.getByRole("button", { name: /^Add [A-Z]+$/ }).first(),
    ).toBeVisible();

    const [list, viewport] = [
      await page.getByRole("list", { name: "Companies" }).boundingBox(),
      page.viewportSize()!,
    ];
    expect(list!.x).toBeGreaterThanOrEqual(0);
    expect(list!.x + list!.width).toBeLessThanOrEqual(viewport.width);
  });
}

test.describe("feed side", () => {
  async function openFeed(page: Page, query: string) {
    await page.goto(`/e2e-feed${query}`);
    await expectTestPage(
      page,
      page.locator("body[data-hydrated=true]"),
      "/e2e-feed",
      "E2E_FAKE_FEED",
    );
    await page.evaluate(() => document.fonts.ready);
  }

  const stories = (page: Page) =>
    page.getByRole("list", { name: "Stories" }).getByRole("article");

  test("a paused company leaves the stories and chips, and is dimmed in the sidebar", async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await openFeed(page, "?tickers=AAPL,NVDA,MSFT&paused=NVDA");

    // Two stories each for the two shown companies.
    await expect(stories(page)).toHaveCount(4);
    await expect(stories(page).filter({ hasText: "NVDA" })).toHaveCount(0);
    const pills = page.getByRole("group", { name: "Filter by company" });
    await expect(pills.getByRole("button")).toHaveText(["All", "AAPL", "MSFT"]);

    if (!isMobile(page)) {
      const item = page
        .getByRole("list", { name: "Your watchlist" })
        .getByRole("listitem");
      await expect(item).toHaveText([/AAPL/, /NVDA paused/, /MSFT/]);
      await expect(item.nth(1)).toHaveClass(/text-muted-foreground/);
      await expect(item.nth(0)).not.toHaveClass(/text-muted-foreground/);
    }
    expect(problems).toEqual([]);
  });

  test("the sidebar's Manage link and the Watchlist tab open /watchlist", async ({
    page,
  }) => {
    await openFeed(page, "");
    const link = isMobile(page)
      ? page
          .getByRole("navigation", { name: "Tabs" })
          .getByRole("link", { name: "Watchlist" })
      : page
          .getByRole("complementary", { name: "Sidebar" })
          .getByRole("link", { name: "Manage watchlist" });
    await expect(link).toHaveAttribute("href", "/watchlist");

    if (!isMobile(page)) {
      // The sidebar's nav item goes there too.
      await expect(
        page
          .getByRole("navigation", { name: "Main" })
          .getByRole("link", { name: "Watchlist" }),
      ).toHaveAttribute("href", "/watchlist");
    }

    // The real page needs a session, so only the request is checked.
    const request = page.waitForRequest(
      (r) => new URL(r.url()).pathname === "/watchlist",
    );
    await link.click();
    await request;
  });
});
