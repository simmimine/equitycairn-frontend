import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { WatchlistHarness } from "./harness";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Params = { tickers?: string; fail?: string };

async function Content({ searchParams }: { searchParams: Promise<Params> }) {
  // Read the request first so this is rendered per request, never prerendered.
  const { tickers, fail } = await searchParams;
  if (process.env.E2E_FAKE_WATCHLIST !== "1") notFound();
  return <WatchlistHarness tickers={tickers ?? null} fail={fail ?? ""} />;
}

/**
 * Test-only page: the real watchlist page with fake actions, so Playwright can
 * exercise it without Supabase. 404s unless the e2e web server turns it on.
 *
 * `?tickers=AAPL,NVDA:paused` sets the starting list (empty for none; default
 * `AAPL,NVDA,ZZZZ:paused`). `?fail=add,toggle,remove` makes those actions fail
 * with a server error. Add the ticker `LIMIT` for the "too many" answer.
 */
export default function E2EWatchlistPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
