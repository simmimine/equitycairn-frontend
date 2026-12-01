// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NewsPage, NewsStory } from "@/lib/news/client";

const listNews = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/news/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/news/client")>()),
  listNews,
}));

import { NewsApiError } from "@/lib/news/client";

import { getFeed } from "./get-feed";

const GENERATED = "2026-11-29T11:00:00.000Z";
const MINUTE = 60 * 1000;
const ago = (ms: number) => new Date(Date.parse(GENERATED) - ms).toISOString();
const error = vi.fn();

function newsStory(overrides: Partial<NewsStory> = {}): NewsStory {
  return {
    id: "a",
    headline: "Apple files 10-Q",
    publisher: "SEC EDGAR",
    kind: "regulatory_filing",
    url: "https://www.sec.gov/filing/1",
    publishedAt: ago(2 * 60 * MINUTE),
    attribution: "Source: SEC",
    tickers: [{ ticker: "AAPL", company: "Apple Inc." }],
    coverageCount: 3,
    ...overrides,
  };
}

const on = (...tickers: string[]) =>
  tickers.map((ticker) => ({ ticker, showInFeed: true }));

const tagged = (...tickers: string[]) =>
  tickers.map((ticker) => ({ ticker, company: "" }));

function reply(page: Partial<NewsPage> = {}) {
  listNews.mockResolvedValue({
    stories: [newsStory()],
    hasMore: false,
    generatedAt: GENERATED,
    ...page,
  });
}

beforeEach(() => {
  listNews.mockReset();
  reply();
  error.mockReset();
  vi.spyOn(console, "error").mockImplementation(error);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("getFeed", () => {
  it("makes no request for an empty watchlist", async () => {
    vi.useFakeTimers({ now: new Date(GENERATED) });

    await expect(getFeed(on())).resolves.toEqual({
      companies: [],
      stories: [],
      generatedAt: GENERATED,
      unavailable: false,
      hasMore: false,
    });
    expect(listNews).not.toHaveBeenCalled();
  });

  it("makes no request when every company is paused, and lists them", async () => {
    vi.useFakeTimers({ now: new Date(GENERATED) });

    const feed = await getFeed([
      { ticker: "AAPL", showInFeed: false },
      { ticker: "MSFT", showInFeed: false },
    ]);

    expect(listNews).not.toHaveBeenCalled();
    expect(feed.companies).toEqual([
      { ticker: "AAPL", name: "Apple Inc.", shown: false },
      { ticker: "MSFT", name: "Microsoft", shown: false },
    ]);
    expect(feed.stories).toEqual([]);
    expect(feed.unavailable).toBe(false);
  });

  it("requests and matches only the shown companies", async () => {
    reply({
      stories: [
        newsStory({ id: "p", tickers: tagged("MSFT") }),
        newsStory({ id: "both", tickers: tagged("AAPL", "MSFT") }),
      ],
    });

    const feed = await getFeed([
      { ticker: "AAPL", showInFeed: true },
      { ticker: "MSFT", showInFeed: false },
      { ticker: "BRK.B", showInFeed: true },
    ]);

    expect(listNews).toHaveBeenCalledExactlyOnceWith(["AAPL", "BRK-B"]);
    expect(feed.stories.map((s) => [s.id, s.tickers])).toEqual([
      ["both", ["AAPL"]],
    ]);
    expect(feed.companies.map((c) => [c.ticker, c.shown])).toEqual([
      ["AAPL", true],
      ["MSFT", false],
      ["BRK.B", true],
    ]);
  });

  it("maps the reply, with the API's time and more flag", async () => {
    reply({ hasMore: true });

    await expect(getFeed(on("AAPL"))).resolves.toEqual({
      companies: [{ ticker: "AAPL", name: "Apple Inc.", shown: true }],
      stories: [
        {
          id: "a",
          tickers: ["AAPL"],
          headline: "Apple files 10-Q",
          publisher: "SEC EDGAR",
          kind: "filing",
          publishedAt: ago(2 * 60 * MINUTE),
          coverageCount: 3,
          originalUrl: "https://www.sec.gov/filing/1",
          attribution: "Source: SEC",
          isNew: false,
        },
      ],
      generatedAt: GENERATED,
      unavailable: false,
      hasMore: true,
    });
    expect(listNews).toHaveBeenCalledExactlyOnceWith(["AAPL"]);
  });

  it.each([
    ["publisher_report", "news"],
    ["company_release", "news"],
    ["exchange_notice", "news"],
    ["regulatory_filing", "filing"],
  ] as const)("shows a %s as %s", async (kind, expected) => {
    reply({ stories: [newsStory({ kind })] });

    const { stories } = await getFeed(on("AAPL"));

    expect(stories[0].kind).toBe(expected);
  });

  it("asks for at most 50 companies", async () => {
    const many = Array.from({ length: 51 }, (_, i) => `T${i}`);

    const { companies } = await getFeed(on(...many));

    expect(listNews).toHaveBeenCalledExactlyOnceWith(many.slice(0, 50));
    expect(companies.map((c) => c.ticker)).toEqual(many.slice(0, 50));
  });

  it("requests BRK.B as BRK-B and shows it as BRK.B", async () => {
    reply({ stories: [newsStory({ tickers: tagged("BRK-B") })] });

    const feed = await getFeed(on("BRK.B"));

    expect(listNews).toHaveBeenCalledExactlyOnceWith(["BRK-B"]);
    expect(feed.stories[0].tickers).toEqual(["BRK.B"]);
    expect(feed.companies[0].ticker).toBe("BRK.B");
  });

  it("keeps only followed tickers, in watchlist order, once each", async () => {
    reply({
      stories: [newsStory({ tickers: tagged("MSFT", "TSLA", "AAPL", "AAPL") })],
    });

    const { stories } = await getFeed(on("AAPL", "NVDA", "MSFT"));

    expect(stories[0].tickers).toEqual(["AAPL", "MSFT"]);
  });

  it("drops a story with no followed ticker and keeps the order", async () => {
    reply({
      stories: [
        newsStory({ id: "c" }),
        newsStory({ id: "other", tickers: tagged("TSLA") }),
        newsStory({ id: "none", tickers: [] }),
        newsStory({ id: "b" }),
      ],
    });

    const { stories } = await getFeed(on("AAPL"));

    expect(stories.map((s) => s.id)).toEqual(["c", "b"]);
  });

  it("names a company from our list, else the API, else not at all", async () => {
    reply({
      stories: [
        newsStory({
          id: "a",
          tickers: [
            { ticker: "AAPL", company: "APPLE INC /CA/" },
            { ticker: "BRK-B", company: "" },
            { ticker: "ZZZZ", company: "" },
          ],
        }),
        newsStory({
          id: "b",
          tickers: [{ ticker: "BRK-B", company: "Berkshire Hathaway" }],
        }),
      ],
    });

    const { companies } = await getFeed(on("AAPL", "BRK.B", "ZZZZ", "QQQQ"));

    expect(companies).toEqual([
      { ticker: "AAPL", name: "Apple Inc.", shown: true },
      { ticker: "BRK.B", name: "Berkshire Hathaway", shown: true },
      { ticker: "ZZZZ", name: null, shown: true },
      { ticker: "QQQQ", name: null, shown: true },
    ]);
  });

  it("marks stories published under 60 minutes before the reply as new", async () => {
    reply({
      stories: [
        newsStory({ id: "fresh", publishedAt: ago(60 * MINUTE - 1) }),
        newsStory({ id: "hour", publishedAt: ago(60 * MINUTE) }),
      ],
    });

    const { stories } = await getFeed(on("AAPL"));

    expect(stories.map((s) => s.isNew)).toEqual([true, false]);
  });

  it("is unavailable, and logs why, when the news API fails", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-29T12:34:00.000Z") });
    listNews.mockRejectedValue(new NewsApiError("news API: HTTP 500"));

    await expect(getFeed(on("AAPL", "ZZZZ"))).resolves.toEqual({
      companies: [
        { ticker: "AAPL", name: "Apple Inc.", shown: true },
        { ticker: "ZZZZ", name: null, shown: true },
      ],
      stories: [],
      generatedAt: "2026-11-29T12:34:00.000Z",
      unavailable: true,
      hasMore: false,
    });
    expect(error.mock.calls).toEqual([["news API: HTTP 500"]]);
  });

  it("does not catch other errors", async () => {
    listNews.mockRejectedValue(new TypeError("a bug"));

    await expect(getFeed(on("AAPL"))).rejects.toThrow("a bug");
    expect(error).not.toHaveBeenCalled();
  });
});

// Through the real client, so only the network is faked.
describe("getFeed on the real client", () => {
  const apiStory = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    headline: "Berkshire files 10-Q",
    publisher: "SEC EDGAR",
    kind: "regulatory_filing",
    url: "https://www.sec.gov/filing/1",
    published_at: ago(MINUTE),
    source: { attribution: "Source: SEC" },
    tickers: [{ ticker: "BRK-B", company: "Berkshire Hathaway" }],
    ...overrides,
  });

  beforeEach(async () => {
    const real =
      await vi.importActual<typeof import("@/lib/news/client")>(
        "@/lib/news/client",
      );
    listNews.mockImplementation(real.listNews);
    vi.stubEnv("NEWS_API_URL", "http://news.test");
    vi.stubEnv("NEWS_API_KEY", "test-key");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("drops a malformed story and shows the rest", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          data: [
            apiStory("a"),
            apiStory("bad", { headline: "" }),
            apiStory("c"),
          ],
          next_cursor: null,
          generated_at: GENERATED,
        }),
      ),
    );

    const feed = await getFeed(on("BRK.B"));

    expect(feed.stories.map((s) => s.id)).toEqual(["a", "c"]);
    expect(feed.unavailable).toBe(false);
  });
});
