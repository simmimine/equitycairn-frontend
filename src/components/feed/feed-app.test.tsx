import { fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Feed } from "@/lib/feed/types";
import { stubMatchMedia, stubResizeObserver } from "@/test-utils/dom-stubs";
import { makeFeed, makeStory } from "@/test-utils/feed-fixtures";

import { FeedApp } from "./feed-app";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const NOW = "2026-11-25T12:00:00.000Z";
const SEARCH = "Search companies, tickers, or stories";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const aged = (id: string, ticker: string, age: number, filing = false) =>
  makeStory({
    id,
    tickers: [ticker],
    headline: `Headline ${id}`,
    publisher: filing ? "SEC EDGAR" : "Example Wire",
    publishedAt: new Date(Date.parse(NOW) - age).toISOString(),
  });

const feed: Feed = makeFeed({
  generatedAt: NOW,
  stories: [
    makeStory({
      id: "services",
      headline: "Apple updates its services lineup",
      publisher: "Example Wire",
      publishedAt: new Date(Date.parse(NOW) - HOUR).toISOString(),
    }),
    aged("nvda", "NVDA", 2 * HOUR),
    aged("msft", "MSFT", 3 * HOUR, true),
    aged("week", "AAPL", 3 * DAY),
    aged("month", "NVDA", 14 * DAY, true),
    aged("old", "MSFT", 45 * DAY),
  ],
});

/** A feed for Apple alone, with no filing in it. */
const appleOnly = makeFeed({
  generatedAt: NOW,
  companies: [{ ticker: "AAPL", name: "Apple Inc.", shown: true }],
  stories: [aged("one", "AAPL", HOUR), aged("two", "AAPL", 2 * HOUR)],
});

function renderApp(f: Feed = feed, firstName: string | null = "Ann") {
  return render(
    <FeedApp feed={f} firstName={firstName} signOutAction={vi.fn()} />,
  );
}

const stories = () =>
  within(screen.getByRole("list", { name: "Stories" })).getAllByRole("article");
const pill = (name: string) =>
  within(screen.getByRole("group", { name: "Filter by company" })).getByRole(
    "button",
    { name },
  );
const search = () => screen.getByRole("searchbox", { name: SEARCH });

// jsdom has neither; the header, sidebar and tab bar use both.
beforeEach(() => {
  stubMatchMedia();
  stubResizeObserver();
});

describe("FeedApp", () => {
  it("lays out the header, sidebar, main, context panel and tab bar", () => {
    renderApp();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: "Sidebar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: "Coverage at a glance" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Tabs" }),
    ).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(
      within(main).getByRole("heading", {
        level: 1,
        name: "News for your watchlist",
      }),
    ).toBeInTheDocument();
    expect(
      within(main).getByText(
        "Company coverage, grouped and ordered by publication time.",
      ),
    ).toBeInTheDocument();
    expect(
      within(main).getByText("Coverage around your followed companies."),
    ).toBeInTheDocument();
    expect(within(main).getByText("Newest first")).toBeInTheDocument();
    expect(within(main).queryByText("Example items")).toBeNull();
    expect(screen.queryByText(/Example content only/)).toBeNull();
    expect(screen.queryByText(/Showing the newest 100 stories/)).toBeNull();
  });

  it("shows every story, newest first", () => {
    renderApp();
    expect(stories()).toHaveLength(6);
    expect(
      within(stories()[0]).getByRole("heading", {
        name: "Apple updates its services lineup",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("6 stories shown")).toBeInTheDocument();
  });

  it("narrows by ticker", () => {
    renderApp();
    fireEvent.click(pill("AAPL"));
    expect(pill("AAPL")).toHaveAttribute("aria-pressed", "true");
    expect(stories()).toHaveLength(2);
    for (const story of stories()) {
      expect(within(story).getByText("AAPL")).toBeInTheDocument();
    }
    fireEvent.click(pill("All"));
    expect(stories()).toHaveLength(6);
  });

  it("narrows by time range", () => {
    renderApp();
    const time = screen.getByRole("combobox", { name: "Time range" });
    fireEvent.change(time, { target: { value: "24h" } });
    expect(stories()).toHaveLength(3);
    fireEvent.change(time, { target: { value: "7d" } });
    expect(stories()).toHaveLength(4);
    fireEvent.change(time, { target: { value: "30d" } });
    expect(stories()).toHaveLength(5);
  });

  it("narrows by source", () => {
    renderApp();
    fireEvent.change(screen.getByRole("combobox", { name: "Source" }), {
      target: { value: "SEC EDGAR" },
    });
    expect(stories()).toHaveLength(2);
    for (const story of stories()) {
      expect(within(story).getByText("SEC EDGAR")).toBeInTheDocument();
    }
  });

  it("narrows by search and announces the count", () => {
    renderApp();
    fireEvent.change(search(), { target: { value: "services" } });
    expect(stories()).toHaveLength(1);
    expect(screen.getByText("1 story shown")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  it("clears every filter after a combination that matches nothing", () => {
    renderApp();
    fireEvent.click(pill("AAPL"));
    fireEvent.change(screen.getByRole("combobox", { name: "Time range" }), {
      target: { value: "24h" },
    });
    fireEvent.change(search(), { target: { value: "nothing" } });

    expect(screen.queryByRole("list", { name: "Stories" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "No stories match these filters" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 stories shown")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    // The button is gone: focus must not fall back to the body.
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(stories()).toHaveLength(6);
    expect(search()).toHaveValue("");
    expect(pill("All")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Time range" })).toHaveValue(
      "any",
    );
  });

  it("explains an empty watchlist and shows no filters", () => {
    renderApp(makeFeed({ companies: [], stories: [] }), null);
    expect(
      screen.getByRole("heading", { name: "No companies yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Add companies to your watchlist and their news will appear here.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add companies" })).toHaveAttribute(
      "href",
      "/watchlist",
    );
    expect(
      screen.queryByRole("group", { name: "Filter by company" }),
    ).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("list", { name: "Stories" })).toBeNull();
    expect(screen.queryByText("Newest first")).toBeNull();
    // Nothing that talks about tickers or sources there are none of.
    expect(
      screen.queryByRole("complementary", { name: "Coverage at a glance" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Report a ticker mismatch" }),
    ).toBeNull();
    expect(screen.queryByText(/Example content only/)).toBeNull();
  });

  it("says mismatch reporting is coming soon", () => {
    renderApp();
    fireEvent.click(
      screen.getByRole("button", { name: "Report a ticker mismatch" }),
    );
    expect(
      screen.getByText("Mismatch reporting is coming soon."),
    ).toBeInTheDocument();
  });

  it("pads page scrolling past the header and tab bar only while shown", () => {
    const { unmount } = renderApp();
    expect(document.documentElement).toHaveClass("feed-scroll-padding");
    unmount();
    expect(document.documentElement).not.toHaveClass("feed-scroll-padding");
  });

  it("keeps filters but drops the scroll padding while its route is hidden", () => {
    const view = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <FeedApp feed={feed} firstName="Ann" signOutAction={vi.fn()} />
      </Activity>
    );
    const { rerender } = render(view("visible"));
    fireEvent.click(pill("AAPL"));
    rerender(view("hidden"));
    expect(document.documentElement).not.toHaveClass("feed-scroll-padding");
    rerender(view("visible"));
    expect(document.documentElement).toHaveClass("feed-scroll-padding");
    expect(stories()).toHaveLength(2);
  });

  it("ignores a chosen ticker or source that the new feed does not have", () => {
    const view = (f: Feed, mode: "visible" | "hidden" = "visible") => (
      <Activity mode={mode}>
        <FeedApp feed={f} firstName="Ann" signOutAction={vi.fn()} />
      </Activity>
    );
    const { rerender } = render(view(feed));
    fireEvent.click(pill("NVDA"));
    fireEvent.change(screen.getByRole("combobox", { name: "Source" }), {
      target: { value: "SEC EDGAR" },
    });

    // The watchlist changes while the route is hidden.
    const next = appleOnly;
    rerender(view(feed, "hidden"));
    rerender(view(next));

    expect(stories()).toHaveLength(next.stories.length);
    expect(pill("All")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Source" })).toHaveValue("");
    // Searching afterwards does not bring the stale choices back.
    fireEvent.change(search(), { target: { value: "headline" } });
    expect(stories()).toHaveLength(next.stories.length);
  });

  it("filters a story about two companies under each of them", () => {
    renderApp(
      makeFeed({ stories: [makeStory({ tickers: ["AAPL", "MSFT"] })] }),
    );
    for (const ticker of ["AAPL", "MSFT"]) {
      fireEvent.click(pill(ticker));
      expect(stories()).toHaveLength(1);
    }
    fireEvent.click(pill("NVDA"));
    expect(screen.queryByRole("list", { name: "Stories" })).toBeNull();
  });

  it("says it couldn't load the news, and offers a retry", () => {
    renderApp(makeFeed({ stories: [], unavailable: true }));
    expect(
      screen.getByRole("heading", { name: "We couldn't load your news" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The news service didn't respond. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);

    expect(
      screen.queryByRole("group", { name: "Filter by company" }),
    ).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Newest first")).toBeNull();
    expect(screen.queryByText(/stor(y|ies) shown/)).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "No stories yet" }),
    ).toBeNull();
    // The watchlist is still known.
    expect(
      screen.getByRole("list", { name: "Your watchlist" }),
    ).toHaveTextContent("AAPL");
  });

  const down = makeFeed({ stories: [], unavailable: true });
  const retry = () => screen.getByRole("button", { name: "Try again" });
  const app = (f: Feed, mode: "visible" | "hidden" = "visible") => (
    <Activity mode={mode}>
      <FeedApp feed={f} firstName="Ann" signOutAction={vi.fn()} />
    </Activity>
  );

  it("moves focus to the heading when a retry removes the focused button", () => {
    const { rerender } = render(app(down));
    retry().focus();
    // A retry that fails leaves focus where it was.
    rerender(app({ ...down }));
    expect(retry()).toHaveFocus();

    rerender(app(feed));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("still moves focus after the window lost it during a retry", () => {
    const { rerender } = render(app(down));
    retry().focus();
    // Switching tab or window: a blur, with the button still the active element.
    fireEvent.blur(retry());
    expect(retry()).toHaveFocus();

    rerender(app(feed));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("leaves focus alone after a retry if the button did not have it", () => {
    const { rerender } = render(app(down));
    rerender(app(feed));
    expect(document.body).toHaveFocus();

    rerender(app(down));
    retry().focus();
    search().focus();
    rerender(app(feed));
    expect(search()).toHaveFocus();

    // Left for nowhere in particular.
    rerender(app(down));
    retry().focus();
    retry().blur();
    rerender(app(feed));
    expect(document.body).toHaveFocus();
  });

  it("does not move focus for a retry button focused before its route was hidden", () => {
    const { rerender } = render(app(down));
    retry().focus();
    rerender(app(down, "hidden"));
    rerender(app(feed, "hidden"));
    rerender(app(feed));
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });

  it("announces the count after a retry, in a region that was already there", () => {
    const { container, rerender } = render(app(down));
    const region = container.querySelector('p[aria-live="polite"]');
    expect(region).toBeEmptyDOMElement();

    rerender(app(feed));
    expect(screen.getByText("6 stories shown")).toBe(region);
  });

  it("leaves a paused company out of the chips and the context panel", () => {
    renderApp(
      makeFeed({
        generatedAt: NOW,
        companies: [
          { ticker: "AAPL", name: "Apple Inc.", shown: true },
          { ticker: "MSFT", name: "Microsoft", shown: false },
        ],
        stories: [aged("one", "AAPL", HOUR)],
      }),
    );
    const chips = screen.getByRole("group", { name: "Filter by company" });
    expect(
      within(chips)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["All", "AAPL"]);
    const panel = screen.getByRole("complementary", {
      name: "Coverage at a glance",
    });
    expect(within(panel).queryByText("MSFT")).toBeNull();
    // The sidebar still lists it.
    const list = screen.getByRole("list", { name: "Your watchlist" });
    expect(within(list).getByText("MSFT")).toBeInTheDocument();
    expect(within(list).getByText("paused")).toBeInTheDocument();
  });

  it("says there are no stories yet when every company is paused", () => {
    renderApp(
      makeFeed({
        companies: [{ ticker: "AAPL", name: "Apple Inc.", shown: false }],
        stories: [],
      }),
    );
    expect(
      screen.getByRole("heading", { name: "No stories yet" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "No companies yet" }),
    ).toBeNull();
    expect(
      screen.queryByRole("group", { name: "Filter by company" }),
    ).toBeNull();
    expect(
      screen.getByText(
        "All your companies are paused. Turn one on in your watchlist to see its news.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open your watchlist" }),
    ).toHaveAttribute("href", "/watchlist");
    // No panel with a heading and no rows.
    expect(
      screen.queryByRole("complementary", { name: "Coverage at a glance" }),
    ).toBeNull();
  });

  it("says there are no stories yet, with no filters", () => {
    renderApp(makeFeed({ stories: [] }));
    expect(
      screen.getByRole("heading", { name: "No stories yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Nothing has been published for your watchlist recently.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Filter by company" }),
    ).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Newest first")).toBeNull();
    expect(
      screen.queryByRole("heading", {
        name: "No stories match these filters",
      }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says when only the newest stories are shown, below the list", () => {
    renderApp({ ...feed, hasMore: true });
    const note = screen.getByText(
      "Showing the newest 100 stories. Filters and search cover only these.",
    );
    expect(
      screen
        .getByRole("list", { name: "Stories" })
        .compareDocumentPosition(note),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // It still applies when the filters match none of them.
    fireEvent.change(search(), { target: { value: "nothing" } });
    expect(note).toBeInTheDocument();
  });

  it("has no newest-100 note without stories", () => {
    renderApp(makeFeed({ stories: [], hasMore: true }));
    expect(screen.queryByText(/Showing the newest 100 stories/)).toBeNull();
  });
});
