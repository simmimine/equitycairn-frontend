import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { getFeed } from "@/lib/feed/get-feed";

import { FeedHarness } from "./harness";

export const metadata: Metadata = { robots: { index: false, follow: false } };

async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  // Read the request first so this is rendered per request, never prerendered
  // (a prerender would bake in the env var as it was at build time).
  const q = await searchParams;
  if (process.env.E2E_FAKE_FEED !== "1") notFound();
  // As the real session lookup does before /feed asks for news. With no tickers
  // `getFeed` reads the clock without fetching, which a prerender may not.
  await connection();
  const tickers = (q.tickers ?? "AAPL,NVDA,MSFT")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const name = q.name ?? "Simeon";
  const paused = new Set(
    (q.paused ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
  );
  const feed = await getFeed(
    tickers.map((ticker) => ({ ticker, showInFeed: !paused.has(ticker) })),
  );
  return <FeedHarness feed={feed} firstName={name || null} />;
}

/**
 * Test-only page: the real feed, with stories from `NEWS_API_URL`, and a fake
 * sign out, so Playwright can exercise it without Supabase. 404s unless the e2e
 * web server (playwright.config.ts) turns it on.
 *
 * `?tickers=AAPL,NVDA,MSFT` (empty for none), `?paused=NVDA` (those of the
 * tickers that are paused, shown dimmed in the sidebar only) and `?name=Simeon`
 * (empty for none).
 */
export default function E2EFeedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
