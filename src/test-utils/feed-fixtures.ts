import type { Feed, Story } from "@/lib/feed/types";

export function makeStory(overrides: Partial<Story> = {}): Story {
  return {
    id: "s1",
    tickers: ["AAPL"],
    headline: "Apple files its quarterly report",
    publisher: "SEC EDGAR",
    kind: "news",
    publishedAt: "2026-11-25T11:30:00.000Z",
    coverageCount: 1,
    originalUrl: "https://www.sec.gov/filing/1",
    attribution: "Source: SEC EDGAR",
    isNew: false,
    ...overrides,
  };
}

export function makeFeed(overrides: Partial<Feed> = {}): Feed {
  return {
    companies: [
      { ticker: "AAPL", name: "Apple Inc.", shown: true },
      { ticker: "NVDA", name: "NVIDIA", shown: true },
      { ticker: "MSFT", name: "Microsoft", shown: true },
    ],
    stories: [makeStory()],
    generatedAt: "2026-11-25T12:00:00.000Z",
    unavailable: false,
    hasMore: false,
    ...overrides,
  };
}
