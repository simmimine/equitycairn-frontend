import "server-only";

import { listNews, NewsApiError, type NewsStory } from "@/lib/news/client";
import type { WatchlistEntry } from "@/lib/watchlist/store";

import { companyName } from "./format";
import type { Company, Feed, Story } from "./types";

const MAX_TICKERS = 50;
const NEW_FOR = 60 * 60 * 1000;

/** We write share classes as `BRK.B`, the news API as `BRK-B`. */
const apiTicker = (ticker: string) => ticker.replaceAll(".", "-");

/**
 * The newest stories for the companies the user shows in their feed, from the
 * news API. Paused companies are still returned, flagged, but never asked for.
 * When the API fails, the companies are still returned and the feed is
 * `unavailable`.
 */
export async function getFeed(watchlist: WatchlistEntry[]): Promise<Feed> {
  // Sliced before the paused filter: only harmless while MAX_TICKERS equals the database cap (50).
  const listed = watchlist.slice(0, MAX_TICKERS);
  const followed = listed.filter((e) => e.showInFeed).map((e) => e.ticker);
  const toCompanies = (stories: NewsStory[]) =>
    listed.map((e) => toCompany(e, stories));
  const withoutStories = (unavailable: boolean): Feed => ({
    companies: toCompanies([]),
    stories: [],
    generatedAt: new Date().toISOString(),
    unavailable,
    hasMore: false,
  });
  // The API reads "no tickers" as every company, so it must not be asked: not
  // for an empty watchlist, nor for one that is all paused.
  if (followed.length === 0) return withoutStories(false);

  let page;
  try {
    page = await listNews(followed.map(apiTicker));
  } catch (error) {
    if (!(error instanceof NewsApiError)) throw error;
    console.error(error.message);
    return withoutStories(true);
  }

  const generated = Date.parse(page.generatedAt);
  return {
    companies: toCompanies(page.stories),
    stories: page.stories.flatMap((story) => {
      const found = toStory(story, followed, generated);
      return found ? [found] : [];
    }),
    generatedAt: page.generatedAt,
    unavailable: false,
    hasMore: page.hasMore,
  };
}

/** Our own name for the company, else the first one the API gives. */
function toCompany(
  { ticker, showInFeed }: WatchlistEntry,
  stories: NewsStory[],
): Company {
  const fromApi = () =>
    stories
      .flatMap((story) => story.tickers)
      .find((t) => t.ticker === apiTicker(ticker) && t.company)?.company;
  return {
    ticker,
    name: companyName(ticker) ?? fromApi() ?? null,
    shown: showInFeed,
  };
}

/** Null for a story about none of the followed companies. */
function toStory(
  story: NewsStory,
  followed: string[],
  generated: number,
): Story | null {
  const named = new Set(story.tickers.map((t) => t.ticker));
  const tickers = followed.filter((ticker) => named.has(apiTicker(ticker)));
  if (tickers.length === 0) return null;
  return {
    id: story.id,
    tickers,
    headline: story.headline,
    publisher: story.publisher,
    kind: story.kind === "regulatory_filing" ? "filing" : "news",
    publishedAt: story.publishedAt,
    coverageCount: story.coverageCount,
    originalUrl: story.url,
    attribution: story.attribution,
    isNew: generated - Date.parse(story.publishedAt) < NEW_FOR,
  };
}
