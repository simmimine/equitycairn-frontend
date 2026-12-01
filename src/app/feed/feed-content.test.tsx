import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia, stubResizeObserver } from "@/test-utils/dom-stubs";

const requireUser = vi.fn();
const signOut = vi.hoisted(() => vi.fn());
const getProfile = vi.fn();
const listWatchlist = vi.fn();
const listNews = vi.fn();
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("@/lib/auth/session", () => ({ requireUser: () => requireUser() }));
vi.mock("@/lib/onboarding/store", () => ({
  getProfile: (...a: unknown[]) => getProfile(...a),
}));
vi.mock("@/lib/watchlist/store", () => ({
  listWatchlist: (...a: unknown[]) => listWatchlist(...a),
}));
vi.mock("@/app/actions/login", () => ({ signOut }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => redirect(u),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/news/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/news/client")>()),
  listNews: (...a: unknown[]) => listNews(...a),
}));

import { NewsApiError } from "@/lib/news/client";

import { FeedContent } from "./feed-content";

const newsStory = (id: string, ticker: string) => ({
  id,
  headline: `Headline ${id}`,
  publisher: "SEC EDGAR",
  kind: "regulatory_filing",
  url: "https://www.sec.gov/filing/1",
  publishedAt: "2026-11-29T10:00:00.000Z",
  attribution: "Source: SEC",
  tickers: [{ ticker, company: "" }],
  coverageCount: 1,
});

beforeEach(() => {
  // jsdom has neither; the feed's header, sidebar and tab bar use both.
  stubMatchMedia();
  stubResizeObserver();
  vi.clearAllMocks();
  requireUser.mockResolvedValue({ id: "u1" });
  listNews.mockResolvedValue({
    stories: [newsStory("a", "AAPL"), newsStory("m", "MSFT")],
    hasMore: false,
    generatedAt: "2026-11-29T11:00:00.000Z",
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FeedContent", () => {
  it("sends users who haven't onboarded to /onboarding", async () => {
    getProfile.mockResolvedValue(null);
    await expect(FeedContent()).rejects.toThrow("NEXT_REDIRECT:/onboarding");
    getProfile.mockResolvedValue({ onboardedAt: null });
    await expect(FeedContent()).rejects.toThrow("NEXT_REDIRECT:/onboarding");
  });

  it("shows the feed for an onboarded user's watchlist", async () => {
    getProfile.mockResolvedValue({
      firstName: "Ann",
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([
      { ticker: "AAPL", showInFeed: true },
      { ticker: "MSFT", showInFeed: true },
    ]);
    render(await FeedContent());
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "News for your watchlist",
      }),
    ).toBeInTheDocument();
    const watchlist = screen.getByRole("list", { name: "Your watchlist" });
    expect(within(watchlist).getByText("AAPL")).toBeInTheDocument();
    expect(within(watchlist).getByText("MSFT")).toBeInTheDocument();
    expect(within(watchlist).getByText("Apple Inc.")).toBeInTheDocument();
    expect(screen.getByText("Ann")).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Stories" })).getAllByRole(
        "article",
      ),
    ).toHaveLength(2);
    expect(listNews).toHaveBeenCalledExactlyOnceWith(["AAPL", "MSFT"]);
    expect(
      screen.getByRole("button", { name: "Account menu" }),
    ).toBeInTheDocument();
  });

  it("wires the account menu to sign out", async () => {
    getProfile.mockResolvedValue({
      firstName: "Ann",
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([{ ticker: "AAPL", showInFeed: true }]);
    render(await FeedContent());
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(signOut).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("keys the feed by user, so one user's filters never reach another", async () => {
    getProfile.mockResolvedValue({
      firstName: "Ann",
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([{ ticker: "AAPL", showInFeed: true }]);
    expect((await FeedContent()).key).toBe("u1");
  });

  it("keeps the watchlist when the news can't be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    listNews.mockRejectedValue(new NewsApiError("news API: HTTP 500"));
    getProfile.mockResolvedValue({
      firstName: "Ann",
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([
      { ticker: "AAPL", showInFeed: true },
      { ticker: "MSFT", showInFeed: true },
    ]);
    render(await FeedContent());
    expect(
      screen.getByRole("heading", { name: "We couldn't load your news" }),
    ).toBeInTheDocument();
    const watchlist = screen.getByRole("list", { name: "Your watchlist" });
    expect(within(watchlist).getByText("AAPL")).toBeInTheDocument();
    expect(within(watchlist).getByText("MSFT")).toBeInTheDocument();
  });

  it("shows no stories, and asks for none, when every company is paused", async () => {
    getProfile.mockResolvedValue({
      firstName: null,
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([
      { ticker: "AAPL", showInFeed: false },
      { ticker: "MSFT", showInFeed: false },
    ]);
    render(await FeedContent());
    expect(
      screen.getByRole("heading", { name: "No stories yet" }),
    ).toBeInTheDocument();
    expect(listNews).not.toHaveBeenCalled();
    const watchlist = screen.getByRole("list", { name: "Your watchlist" });
    expect(within(watchlist).getAllByText("paused")).toHaveLength(2);
  });

  it("asks only for the shown companies", async () => {
    getProfile.mockResolvedValue({
      firstName: null,
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([
      { ticker: "AAPL", showInFeed: true },
      { ticker: "MSFT", showInFeed: false },
    ]);
    render(await FeedContent());
    expect(listNews).toHaveBeenCalledExactlyOnceWith(["AAPL"]);
    const chips = screen.getByRole("group", { name: "Filter by company" });
    expect(within(chips).getByText("AAPL")).toBeInTheDocument();
    expect(within(chips).queryByText("MSFT")).not.toBeInTheDocument();
  });

  it("shows an empty state with no tickers", async () => {
    getProfile.mockResolvedValue({
      firstName: null,
      onboardedAt: "2026-11-24T00:00:00Z",
    });
    listWatchlist.mockResolvedValue([]);
    render(await FeedContent());
    expect(
      screen.getByRole("heading", { name: "No companies yet" }),
    ).toBeInTheDocument();
    expect(listNews).not.toHaveBeenCalled();
  });
});
