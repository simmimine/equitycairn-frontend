import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import {
  COLOR,
  NEWS_API_KEY,
  NEWS_API_URL,
  OVERSIZE_TICKER,
  REFUSED_TICKER,
  calls,
  expectNoSidewaysScroll,
  expectTestPage,
  isMobile,
  serverFailure,
  setDefaultFontSize,
  watchConsole,
} from "./helpers";

// Drives the real FeedApp and its real news client against a fake news server
// (e2e/fake-news-api.mjs), with a fake sign out (see src/app/e2e-feed). Runs in
// the desktop and mobile projects.

const DEFAULT = ["AAPL", "NVDA", "MSFT"];
const FIFTY = Array.from({ length: 50 }, (_, i) => `T${i}`);
/** Each default ticker has one story from the past hour and one older one. */
const ALL_STORIES = 6;

async function open(page: Page, query = "") {
  await page.goto(`/e2e-feed${query}`);
  await expectTestPage(
    page,
    page.locator("body[data-hydrated=true]"),
    "/e2e-feed",
    "E2E_FAKE_FEED",
  );
  // A late font swap would move things after a test has measured them.
  await page.evaluate(() => document.fonts.ready);
}

const stories = (page: Page) =>
  page.getByRole("list", { name: "Stories" }).getByRole("article");

const searchBox = (page: Page) =>
  page.getByRole("searchbox", {
    name: "Search companies, tickers, or stories",
  });

async function search(page: Page, text: string) {
  await (
    isMobile(page)
      ? page.getByRole("button", { name: "Search" })
      : searchBox(page)
  ).click();
  await expect(searchBox(page)).toBeFocused();
  await searchBox(page).fill(text);
}

const notice = (page: Page) =>
  page.getByRole("status").filter({ hasText: "is coming soon." });

test.describe("feed page", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
    await open(page);
  });

  test.afterEach(() => {
    expect(problems).toEqual([]);
  });

  test("shows the boards' content", async ({ page }) => {
    await expect(
      page.getByRole("heading", { level: 1, name: "News for your watchlist" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        isMobile(page)
          ? "Coverage around your followed companies."
          : "Company coverage, grouped and ordered by publication time.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "equitycairn" }),
    ).toHaveAttribute("href", "/feed");

    const pills = page.getByRole("group", { name: "Filter by company" });
    await expect(pills.getByRole("button")).toHaveText(["All", ...DEFAULT]);
    await expect(pills.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await expect(stories(page)).toHaveCount(ALL_STORIES);
    const [first, second, third] = await stories(page).all();
    await expect(first).toContainText("AAPL");
    await expect(first).toContainText(
      "Example coverage: company updates its services lineup",
    );
    await expect(first).toContainText("Example Publisher");
    await expect(first).toContainText("25 Nov · 11:42 UTC");
    await expect(first).toContainText("3 reports grouped");
    await expect(first).toContainText("Credit: Example Publisher");
    await expect(first).toContainText("NEW");
    await expect(second).toContainText(
      "Example coverage: new platform draws data-center interest",
    );
    await expect(second).toContainText("1 source link");
    await expect(second).toContainText("Credit: Example Wire");
    await expect(third).toContainText(
      "Example filing: quarterly report adds context to company updates",
    );
    await expect(third).toContainText("Filed document · original link");
    await expect(third).not.toContainText("NEW");
    await expect(page.getByText("6 stories shown")).toBeAttached();
    // Real stories: nothing calls them samples or examples.
    await expect(page.getByText("SAMPLE", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Example items")).toHaveCount(0);
    await expect(page.getByText(/Example content only/)).toHaveCount(0);
    await expect(page.getByText(/newest 100 stories/)).toHaveCount(0);

    const mobile = isMobile(page);
    await expect(page.getByRole("navigation", { name: "Tabs" })).toBeVisible({
      visible: mobile,
    });
    await expect(
      page.getByRole("complementary", { name: "Sidebar" }),
    ).toBeVisible({ visible: !mobile });
    const panel = page.getByRole("complementary", {
      name: "Coverage at a glance",
    });
    await expect(panel).toBeVisible({ visible: !mobile });
    if (!mobile) {
      // Not ⌘ on this platform; hydrating it raised no warning (afterEach).
      await expect(page.getByRole("banner").locator("kbd")).toHaveText(
        "Ctrl K",
      );
      await expect(page.getByText("Newest first")).toBeVisible();
      await expect(panel).toContainText("Apple Inc.");
      await expect(panel).toContainText("NVIDIA");
      await expect(panel).toContainText("Microsoft");
      const watchlist = page.getByRole("list", { name: "Your watchlist" });
      await expect(watchlist.getByRole("listitem")).toHaveCount(3);
      await expect(
        page.getByRole("complementary", { name: "Sidebar" }),
      ).toContainText("Simeon");
    }
    await expectNoSidewaysScroll(page);
  });

  test("the ticker pills filter the stories", async ({ page }) => {
    const pills = page.getByRole("group", { name: "Filter by company" });
    await pills.getByRole("button", { name: "NVDA" }).click();
    await expect(pills.getByRole("button", { name: "NVDA" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(stories(page)).toHaveCount(2);
    for (const story of await stories(page).all()) {
      await expect(story).toContainText("NVDA");
    }
    await expect(page.getByText("2 stories shown")).toBeAttached();
    await pills.getByRole("button", { name: "All" }).click();
    await expect(stories(page)).toHaveCount(ALL_STORIES);
  });

  test("the time range filters the stories", async ({ page }) => {
    const time = page.getByRole("combobox", { name: "Time range" });
    for (const [value, count] of [
      ["24h", 3],
      ["7d", 4],
      ["30d", 5],
      ["any", ALL_STORIES],
    ] as const) {
      await time.selectOption(value);
      await expect(stories(page)).toHaveCount(count);
    }
  });

  test("the source filters the stories", async ({ page }) => {
    const source = page.getByRole("combobox", { name: "Source" });
    await expect(source.getByRole("option")).toHaveText([
      "Any source",
      "Company filing",
      "Example Publisher",
      "Example Wire",
    ]);
    await source.selectOption("Company filing");
    await expect(stories(page)).toHaveCount(2);
    for (const story of await stories(page).all()) {
      await expect(story).toContainText("Company filing");
    }
    await source.selectOption("");
    await expect(stories(page)).toHaveCount(ALL_STORIES);
  });

  test("search filters the stories", async ({ page }) => {
    await search(page, "data-center");
    await expect(stories(page)).toHaveCount(1);
    await expect(stories(page)).toContainText("NVDA");
    // Company names match too.
    await searchBox(page).fill("microsoft");
    await expect(stories(page)).toHaveCount(2);

    await searchBox(page).press("Escape");
    // Hidden on phones by then, so not found by role.
    await expect(page.locator("input[type=search]")).toHaveValue("");
    await expect(stories(page)).toHaveCount(ALL_STORIES);
    if (isMobile(page)) {
      await expect(searchBox(page)).toBeHidden();
      await expect(page.getByRole("button", { name: "Search" })).toBeFocused();
    }
  });

  test("Ctrl+K opens and focuses search", async ({ page }) => {
    if (isMobile(page)) await expect(searchBox(page)).toBeHidden();
    await page.locator("body").click({ position: { x: 1, y: 300 } });
    await page.keyboard.press("Control+k");
    await expect(searchBox(page)).toBeVisible();
    await expect(searchBox(page)).toBeFocused();
    await page.keyboard.type("apple");
    await expect(stories(page)).toHaveCount(2);
  });

  test("a combination that matches nothing, then Clear filters", async ({
    page,
  }) => {
    await page
      .getByRole("group", { name: "Filter by company" })
      .getByRole("button", { name: "AAPL" })
      .click();
    await page
      .getByRole("combobox", { name: "Time range" })
      .selectOption("24h");
    await search(page, "filing");
    await expect(
      page.getByRole("heading", { name: "No stories match these filters" }),
    ).toBeVisible();
    await expect(page.getByRole("list", { name: "Stories" })).toHaveCount(0);
    await expect(page.getByText("0 stories shown")).toBeAttached();

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(stories(page)).toHaveCount(ALL_STORIES);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(searchBox(page)).toHaveValue("");
    await expect(
      page.getByRole("combobox", { name: "Time range" }),
    ).toHaveValue("any");
    await expect(
      page
        .getByRole("group", { name: "Filter by company" })
        .getByRole("button", { name: "All" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("every unbuilt control says it is coming soon", async ({ page }) => {
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    const panel = page.getByRole("complementary", {
      name: "Coverage at a glance",
    });
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    const controls = isMobile(page)
      ? [
          [tabs.getByRole("button", { name: "Watchlist" }), "Watchlist"],
          [tabs.getByRole("button", { name: "Saved" }), "Saved stories"],
          [
            page.getByRole("button", { name: "Report a ticker mismatch" }),
            "Mismatch reporting",
          ],
        ]
      : [
          [page.getByRole("button", { name: "Help" }), "Help"],
          [
            sidebar.getByRole("button", { name: "Saved stories" }),
            "Saved stories",
          ],
          [
            sidebar.getByRole("button", { name: "Manage watchlist" }),
            "Watchlist management",
          ],
          [
            stories(page)
              .first()
              .getByRole("button", { name: "View coverage" }),
            "Coverage view",
          ],
          [
            panel.getByRole("button", { name: "Manage watchlist" }),
            "Watchlist management",
          ],
          [
            page.getByRole("button", { name: "Report a ticker mismatch" }),
            "Mismatch reporting",
          ],
        ];

    for (const [control, feature] of controls as [
      ReturnType<Page["locator"]>,
      string,
    ][]) {
      await control.click();
      await expect(notice(page)).toContainText(`${feature} is coming soon.`);
      await notice(page).getByRole("button", { name: "Dismiss" }).click();
      await expect(notice(page)).toHaveCount(0);
    }
  });

  /** A control that shows a notice, focused and pressed from the keyboard. */
  async function openNotice(page: Page) {
    const control = isMobile(page)
      ? page
          .getByRole("navigation", { name: "Tabs" })
          .getByRole("button", { name: "Watchlist" })
      : page.getByRole("button", { name: "Help" });
    await control.focus();
    await page.keyboard.press("Enter");
    await expect(notice(page)).toContainText("is coming soon.");
    return control;
  }

  test("Dismiss and Escape hand focus back to the control", async ({
    page,
  }) => {
    const control = await openNotice(page);
    await notice(page).getByRole("button", { name: "Dismiss" }).focus();
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveCount(0);
    await expect(control).toBeFocused();

    await page.keyboard.press("Enter");
    await notice(page).getByRole("button", { name: "Dismiss" }).focus();
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    await expect(control).toBeFocused();
  });

  test("Dismiss focuses the heading when the control was filtered away", async ({
    page,
  }) => {
    test.skip(isMobile(page), "phones have no View coverage");
    // The first story is AAPL's, so choosing NVDA removes it.
    await stories(page)
      .first()
      .getByRole("button", { name: "View coverage" })
      .press("Enter");
    await page
      .getByRole("group", { name: "Filter by company" })
      .getByRole("button", { name: "NVDA" })
      .click();
    await notice(page).getByRole("button", { name: "Dismiss" }).press("Enter");
    await expect(notice(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });

  test("Escape focuses the heading when the control is now hidden", async ({
    page,
  }) => {
    test.skip(isMobile(page), "phones have no Help");
    await openNotice(page);
    const dismiss = notice(page).getByRole("button", { name: "Dismiss" });
    await dismiss.focus();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Help" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });

  test("Escape closes a notice before it clears the search", async ({
    page,
  }) => {
    await openNotice(page);
    await search(page, "microsoft");
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    await expect(searchBox(page)).toHaveValue("microsoft");
    await expect(searchBox(page)).toBeFocused();
    await expect(stories(page)).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.locator("input[type=search]")).toHaveValue("");
  });

  test("select text is 16px for touch and 12px for a mouse, at any width", async ({
    page,
  }) => {
    // A touch screen zooms in on a focused field under 16px.
    const expected = isMobile(page) ? "16px" : "12px";
    for (const width of [390, 900]) {
      await page.setViewportSize({ width, height: 800 });
      for (const name of ["Time range", "Source"]) {
        await expect(page.getByRole("combobox", { name })).toHaveCSS(
          "font-size",
          expected,
        );
      }
    }
  });

  test("the notice sits clear of the tab bar", async ({ page }) => {
    test.skip(!isMobile(page), "the tab bar is phone only");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await tabs.getByRole("button", { name: "Watchlist" }).click();
    const box = (await notice(page).locator("> div").boundingBox())!;
    const bar = (await tabs.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  });

  test("the original link opens the source in a new tab", async ({ page }) => {
    const link = stories(page)
      .first()
      .getByRole("link", { name: /Original story/ });
    await expect(link).toHaveAttribute(
      "href",
      "https://example.com/AAPL/latest",
    );
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toContainText("(opens in a new tab)");
  });

  test("links to settings from the menu, sidebar or tab bar", async ({
    page,
  }) => {
    const href = "/settings?from=/feed";
    const profile = isMobile(page)
      ? page
          .getByRole("navigation", { name: "Tabs" })
          .getByRole("link", { name: "Profile" })
      : page
          .getByRole("complementary", { name: "Sidebar" })
          .getByRole("link", { name: /Personal workspace/ });
    await expect(profile).toHaveAttribute("href", href);
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(
      page.getByRole("dialog").getByRole("link", { name: "Settings" }),
    ).toHaveAttribute("href", href);
  });

  test("the account menu signs out", async ({ page }) => {
    await page.getByRole("button", { name: "Account menu" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Simeon");
    await dialog.getByRole("button", { name: "Sign out" }).click();
    await expect
      .poll(() => calls(page))
      .toEqual([{ action: "signOut", args: [] }]);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`uses the ${scheme} board colours`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.reload();
      await expect(page.locator("body[data-hydrated=true]")).toBeAttached();
      const c = COLOR[scheme];
      await expect(page.locator("body")).toHaveCSS("background-color", c.page);
      await expect(page.getByRole("banner")).toHaveCSS(
        "background-color",
        c.card,
      );
      const card = stories(page).first();
      await expect(card).toHaveCSS("background-color", c.card);
      await expect(card).toHaveCSS("border-top-color", c.border);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS(
        "color",
        c.text,
      );
      await expect(
        page
          .getByRole("group", { name: "Filter by company" })
          .getByRole("button", { name: "All" }),
      ).toHaveCSS("background-color", COLOR.primary);
      const chrome = isMobile(page)
        ? page.getByRole("navigation", { name: "Tabs" })
        : page.getByRole("complementary", { name: "Coverage at a glance" });
      await expect(chrome).toHaveCSS("background-color", c.card);
      if (!isMobile(page)) {
        await expect(
          page.getByRole("complementary", { name: "Sidebar" }),
        ).toHaveCSS("background-color", c.card);
      }
    });
  }
});

test.describe("unusual watchlists", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
  });

  test.afterEach(() => {
    expect(problems).toEqual([]);
  });

  test("an empty watchlist says so and offers no filters", async ({ page }) => {
    await open(page, "?tickers=");
    await expect(
      page.getByRole("heading", { name: "No companies yet" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Add companies to follow and their news will appear here. Adding companies is coming soon.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Filter by company" }),
    ).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Stories" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Report a ticker mismatch" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("complementary", { name: "Coverage at a glance" }),
    ).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test("no first name still reads sensibly", async ({ page }) => {
    await open(page, "?name=");
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByRole("dialog")).toContainText("Your account");
    if (!isMobile(page)) {
      await expect(
        page.getByRole("complementary", { name: "Sidebar" }),
      ).toContainText("Your account");
    }
  });

  test("unknown tickers show the ticker, never undefined", async ({ page }) => {
    await open(page, "?tickers=ZZZZ,BRK.B");
    await expect(stories(page)).toHaveCount(4);
    await expect(page.locator("body")).not.toContainText("undefined");
    await expect(page.locator("body")).not.toContainText("null");
    await expect(stories(page).first()).toContainText("ZZZZ");
  });

  test("50 tickers stay usable", async ({ page }) => {
    await open(page, `?tickers=${FIFTY.join(",")}`);
    const pills = page.getByRole("group", { name: "Filter by company" });
    await expect(pills.getByRole("button")).toHaveCount(51);
    // The last pill can be reached and used, even in the sideways row.
    await pills.getByRole("button", { name: "T49" }).click();
    await expect(stories(page)).toHaveCount(2);
    await expectNoSidewaysScroll(page);
  });

  test("a long unbroken ticker and name do not widen the page", async ({
    page,
  }) => {
    const long = OVERSIZE_TICKER;
    const name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(3);
    await open(page, `?tickers=${long},AAPL&name=${name}`);
    await expect(stories(page).first()).toContainText(long);
    await expect(
      page
        .getByRole("group", { name: "Filter by company" })
        .getByRole("button", { name: long }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page);
    for (const story of await stories(page).all()) {
      const box = (await story.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    await page.getByRole("button", { name: "Account menu" }).click();
    const dialog = (await page.getByRole("dialog").boundingBox())!;
    expect(dialog.x).toBeGreaterThanOrEqual(0);
    expect(dialog.x + dialog.width).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
    await expectNoSidewaysScroll(page);
  });
});

test.describe("a ticker the API refuses", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
  });

  test.afterEach(() => {
    expect(problems.filter((p) => !serverFailure(400).test(p))).toEqual([]);
  });

  // No pills or story cards here: an unavailable feed has neither. The
  // OVERSIZE test above covers those. On a phone the watchlist is not shown
  // either.
  test("a 42-character one does not widen the page", async ({ page }) => {
    const name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(3);
    await open(page, `?tickers=${REFUSED_TICKER},AAPL&name=${name}`);
    await expect(
      page.getByRole("heading", { name: "We couldn't load your news" }),
    ).toBeVisible();
    if (!isMobile(page)) {
      for (const label of ["Sidebar", "Coverage at a glance"]) {
        await expect(
          page.getByRole("complementary", { name: label }),
        ).toContainText(REFUSED_TICKER);
      }
    }
    await expectNoSidewaysScroll(page);
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test.describe("news states", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
  });

  test.afterEach(async ({ page }) => {
    expect(problems).toEqual([]);
    // The key stays on the server: not in the markup or the data sent with it.
    expect(await page.content()).not.toContain(NEWS_API_KEY);
  });

  test("no stories yet", async ({ page }) => {
    await open(page, "?tickers=NONE");
    await expect(
      page.getByRole("heading", { name: "No stories yet" }),
    ).toBeVisible();
    await expect(
      page.getByText("Nothing has been published for your watchlist recently."),
    ).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Filter by company" }),
    ).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Stories" })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test("says when only the newest 100 are shown", async ({ page }) => {
    await open(page, "?tickers=AAPL,MORE");
    await expect(stories(page)).toHaveCount(4);
    await expect(
      page.getByText(
        "Showing the newest 100 stories. Filters and search cover only these.",
      ),
    ).toBeVisible();
  });

  test("a share class keeps its dot and shows its story", async ({ page }) => {
    // The API only knows it as BRK-B.
    await open(page, "?tickers=BRK.B");
    await expect(stories(page)).toHaveCount(2);
    await expect(stories(page).first()).toContainText("BRK.B");
    await expect(page.locator("body")).not.toContainText("BRK-B");
    if (!isMobile(page)) {
      await expect(
        page.getByRole("complementary", { name: "Coverage at a glance" }),
      ).toContainText("Berkshire Hathaway Inc.");
    }
  });

  test("very long unbroken story text fits at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await open(page, "?tickers=LONG,AAPL,NVDA,MSFT,GOOGL,AMZN");
    const long = stories(page).filter({ hasText: "Headline".repeat(10) });
    await expect(long).toContainText("Publisher".repeat(10));
    await expect(long).toContainText("Attribution".repeat(10));
    for (const ticker of ["LONG", "AAPL", "AMZN"]) {
      await expect(long).toContainText(ticker);
    }
    await expectNoSidewaysScroll(page);
    const box = (await long.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    // Nothing inside the card sticks out of it either.
    expect(
      await long.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(0);
  });
});

test.describe("couldn't load", () => {
  let problems: string[];

  test.beforeEach(async ({ page }) => {
    problems = watchConsole(page);
  });

  test.afterEach(async ({ page }) => {
    // `next dev` replays the server's log line in the browser, so that one is
    // expected here; anything else is not.
    expect(problems.filter((p) => !serverFailure(500).test(p))).toEqual([]);
    expect(problems.join("\n")).not.toContain(NEWS_API_KEY);
    expect(await page.content()).not.toContain(NEWS_API_KEY);
  });

  const card = (page: Page) =>
    page.getByRole("region", { name: "We couldn't load your news" });
  const retry = (page: Page) => card(page).getByRole("button");
  const failedAgain = (page: Page) =>
    card(page).getByText("Still couldn't load your news.");

  test("says so and offers to try again", async ({ page }) => {
    await open(page, "?tickers=AAPL,DOWN");
    await expect(card(page)).toContainText(
      "The news service didn't respond. Try again in a moment.",
    );
    await expect(retry(page)).toHaveText("Try again");
    await retry(page).focus();
    await expect(retry(page)).toBeFocused();
    await expect(failedAgain(page)).toHaveCount(0);
    await expect(
      page.getByRole("group", { name: "Filter by company" }),
    ).toHaveCount(0);
    await expect(page.getByText(/stories shown/)).toHaveCount(0);
    if (!isMobile(page)) {
      await expect(
        page
          .getByRole("list", { name: "Your watchlist" })
          .getByRole("listitem"),
      ).toHaveCount(2);
    }
    await expectNoSidewaysScroll(page);
  });

  test("a retry that fails keeps focus and says so", async ({ page }) => {
    const news = await flakyNews(page);
    await open(page, `?tickers=${news.ticker}`);
    await news.set({ down: true, hold: true });

    await retry(page).focus();
    await page.keyboard.press("Enter");
    await expect(retry(page)).toHaveText("Trying…");
    await expect(retry(page)).toHaveAttribute("aria-disabled", "true");
    await expect(retry(page)).toBeFocused();
    await expect(failedAgain(page)).toHaveCount(0);

    await news.set({ down: true, hold: false });
    await expect(failedAgain(page)).toBeVisible();
    await expect(retry(page)).toHaveText("Try again");
    await expect(retry(page)).toHaveAttribute("aria-disabled", "false");
    await expect(retry(page)).toBeFocused();
  });

  test("a retry that works moves focus to the heading", async ({ page }) => {
    const news = await flakyNews(page);
    await open(page, `?tickers=${news.ticker}`);
    await expect(card(page)).toBeVisible();
    await news.set({ down: false, hold: true });

    await retry(page).focus();
    await page.keyboard.press("Enter");
    await expect(retry(page)).toHaveText("Trying…");
    await expect(retry(page)).toBeFocused();

    await news.set({ down: false, hold: false });
    await expect(stories(page)).toHaveCount(2);
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });

  // The fake server holds a reply for 6s at most (the app gives up at 8s), so
  // each key gets a pending retry of its own and only has to beat that alone.
  test("scroll keys still work while a retry is pending", async ({ page }) => {
    // Short enough that the page scrolls.
    await page.setViewportSize({
      width: page.viewportSize()!.width,
      height: 300,
    });
    const news = await flakyNews(page);
    await open(page, `?tickers=${news.ticker}`);
    await retry(page).focus();

    const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
    for (const [key, direction] of [
      ["ArrowDown", 1],
      ["ArrowUp", -1],
      ["PageDown", 1],
      ["PageUp", -1],
      ["End", 1],
      ["Home", -1],
    ] as const) {
      await news.set({ down: true, hold: true });
      await page.keyboard.press("Enter");
      await expect(retry(page)).toHaveText("Trying…");
      // Start from the end the key moves away from.
      await page.evaluate(
        (down) =>
          window.scrollTo({
            top: down ? 0 : document.documentElement.scrollHeight,
            behavior: "instant",
          }),
        direction > 0,
      );
      const before = await scrollY();
      await page.keyboard.press(key);
      await expect
        .poll(async () => Math.sign((await scrollY()) - before), {
          message: key,
          timeout: 2000,
        })
        .toBe(direction);
      await settled(page);
      // Still pending, and focus has not moved.
      await expect(retry(page)).toHaveText("Trying…");
      await expect(retry(page)).toBeFocused();
      await news.set({ down: true, hold: false });
      await expect(retry(page)).toHaveText("Try again");
    }
    await expect(failedAgain(page)).toBeVisible();
  });

  test("the card fits at 320px, with no gap under the button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const news = await flakyNews(page);
    await open(page, `?tickers=${news.ticker}`);
    /** Space under the button beyond the card's own padding and border. */
    const gap = () =>
      retry(page).evaluate((button) => {
        const section = button.closest("section")!;
        const style = getComputedStyle(section);
        return (
          section.getBoundingClientRect().bottom -
          parseFloat(style.paddingBottom) -
          parseFloat(style.borderBottomWidth) -
          button.getBoundingClientRect().bottom
        );
      });
    await expectNoSidewaysScroll(page);
    expect(Math.abs(await gap())).toBeLessThan(0.5);

    await retry(page).click();
    await expect(failedAgain(page)).toBeVisible();
    await expectNoSidewaysScroll(page);
    const inside = (await card(page).boundingBox())!;
    const message = (await failedAgain(page).boundingBox())!;
    expect(message.x).toBeGreaterThanOrEqual(inside.x);
    expect(message.x + message.width).toBeLessThanOrEqual(
      inside.x + inside.width,
    );
  });
});

/** Waits until a smooth scroll has stopped. */
const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let still = 0;
        const check = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still >= 5) resolve();
          else requestAnimationFrame(check);
        };
        check();
      }),
  );

/**
 * A ticker of this test's own, whose news the test can break, hold back and
 * mend. It starts broken. Unique, so parallel tests and retries never share it.
 */
async function flakyNews(page: Page) {
  const ticker =
    `F${randomUUID().replaceAll("-", "").slice(0, 11)}`.toUpperCase();
  /** `hold` keeps replies back until a later call lets go. */
  const set = async (state: { down: boolean; hold: boolean }) => {
    const reply = await page.request.post(
      `${NEWS_API_URL}/e2e/tickers/${ticker}?down=${Number(state.down)}&hold=${Number(state.hold)}`,
    );
    expect(reply.status()).toBe(204);
  };
  await set({ down: true, hold: false });
  return { ticker, set };
}

test.describe("keyboard", () => {
  test("Tab reaches every control in order", async ({ page }) => {
    await open(page);
    const mobile = isMobile(page);
    const expected = mobile
      ? [
          "equitycairn",
          "Search",
          "Account menu",
          "All",
          ...DEFAULT,
          "Time range",
          "Source",
          ...Array(ALL_STORIES).fill("Original story"),
          "Report a ticker mismatch",
          "Feed",
          "Watchlist",
          "Saved",
          "Profile",
        ]
      : [
          "equitycairn",
          "Search companies, tickers, or stories",
          "Help",
          "Account menu",
          "News feed",
          "Saved stories",
          "Manage watchlist",
          "SSimeonPersonal workspace",
          "All",
          ...DEFAULT,
          "Time range",
          "Source",
          ...Array(ALL_STORIES)
            .fill(["Original story", "View coverage"])
            .flat(),
          "Manage watchlist",
          "Report a ticker mismatch",
        ];

    const reached: string[] = [];
    await page.locator("body").focus();
    for (let i = 0; i < expected.length; i++) {
      await page.keyboard.press("Tab");
      reached.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          const label =
            el.getAttribute("aria-label") ??
            el.textContent?.replace(/[↗→]|\(opens in a new tab\)/g, "") ??
            "";
          return label.trim();
        }),
      );
    }
    expect(reached).toEqual(expected);
  });

  test("a focused element is never hidden under the header or tab bar", async ({
    page,
  }) => {
    await open(page);
    if (isMobile(page)) {
      // The open search row makes the phone header taller.
      await page.getByRole("button", { name: "Search" }).click();
      await expect(searchBox(page)).toBeFocused();
    }
    const header = page.getByRole("banner");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    const mobile = isMobile(page);
    const visibleArea = async () => {
      const top = (await header.boundingBox())!;
      const bottom = mobile
        ? (await tabs.boundingBox())!.y
        : page.viewportSize()!.height;
      return { top: top.y + top.height, bottom };
    };
    /** Walks focus with `key` until it reaches `last`, checking each stop. */
    const walk = async (key: string, last: RegExp) => {
      for (let step = 0; step < 60; step++) {
        await page.keyboard.press(key);
        const focused = page.locator(":focus");
        const inChrome = await focused.evaluate(
          (el) => !!el.closest("header, nav[aria-label='Tabs']"),
        );
        const name = await focused.evaluate(
          (el) => el.getAttribute("aria-label") ?? el.textContent ?? "",
        );
        if (!inChrome) {
          const box = (await focused.boundingBox())!;
          const area = await visibleArea();
          expect(box.y, `${name} under the header`).toBeGreaterThanOrEqual(
            area.top,
          );
          expect(
            box.y + box.height,
            `${name} under the bottom edge`,
          ).toBeLessThanOrEqual(area.bottom);
        }
        if (last.test(name)) return;
      }
      throw new Error(`never reached ${last}`);
    };
    // Down to the end of the page, then back up to the header.
    await walk("Tab", mobile ? /^Feed$/ : /Report a ticker mismatch/);
    await walk("Shift+Tab", mobile ? /^Search$/ : /^Account menu$/);
  });
});

test("narrowing the window lets go of the hidden search field", async ({
  page,
}) => {
  test.skip(isMobile(page), "starts on a desktop");
  await open(page);
  await searchBox(page).click();
  await expect(searchBox(page)).toBeFocused();
  await page.setViewportSize({ width: 400, height: 800 });
  await expect(searchBox(page)).toBeHidden();
  await expect(page.locator("input[type=search]")).not.toBeFocused();
  const toggle = page.getByRole("button", { name: "Search" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // The phone search still opens as usual, and the desktop shows it again.
  await toggle.click();
  await expect(searchBox(page)).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(searchBox(page)).toBeVisible();
});

// 32px is a phone layout even on the desktop's 1280px: `md` is 48rem.
for (const fontSize of [16, 20, 32]) {
  test(`scrolling to focus clears the header, search row and tab bar at a ${fontSize}px font`, async ({
    page,
  }) => {
    // Browsers that align a focused element to the edge (rather than centring
    // it, as Chromium does on Tab) rely on the page's scroll padding.
    await setDefaultFontSize(page, fontSize);
    await open(page);
    await expectScrollPaddingClearsChrome(page);
  });
}

async function expectScrollPaddingClearsChrome(page: Page) {
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  const mobile = await tabs.isVisible();
  for (const searchOpen of mobile ? [false, true] : [false]) {
    if (searchOpen) await page.getByRole("button", { name: "Search" }).click();
    const header = (await page.getByRole("banner").boundingBox())!;
    const bottom = mobile
      ? (await tabs.boundingBox())!.y
      : page.viewportSize()!.height;
    const links = page.getByRole("link", { name: /Original story/ });
    for (const [i, block] of [
      [2, "start"],
      [3, "end"],
    ] as const) {
      await links
        .nth(i)
        .evaluate((el, b) => el.scrollIntoView({ block: b }), block);
      const box = (await links.nth(i).boundingBox())!;
      // Within a pixel: the padding is whole pixels, boxes are not.
      expect(box.y, `${block}, search ${searchOpen}`).toBeGreaterThanOrEqual(
        header.y + header.height - 1,
      );
      expect(box.y + box.height, `${block}`).toBeLessThanOrEqual(bottom + 1);
    }
  }
}

test("/feed redirects signed-out visitors to /login", async ({ page }) => {
  await page.goto("/feed");
  await expect(page).toHaveURL(/\/login$/);
});
