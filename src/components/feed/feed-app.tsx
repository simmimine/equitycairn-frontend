"use client";

import { cn } from "cn";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { SURFACE, TEXT_LINK } from "@/components/brand/styles";
import { Button } from "@/components/ui/button";
import { filterStories, sourcesOf } from "@/lib/feed/filter";
import { NO_FILTERS, type Feed, type FeedFilters } from "@/lib/feed/types";

import { AppHeader } from "./app-header";
import { ComingSoonProvider, useComingSoon } from "./coming-soon";
import { ContextPanel } from "./context-panel";
import { FeedFilterBar } from "./feed-filters";
import { RetryButton } from "./retry-button";
import { Sidebar } from "./sidebar";
import { StoryCard } from "./story-card";
import { FOCUS_RING } from "./styles";
import { TabBar } from "./tab-bar";

/** Set on <html> while the feed is on screen; see globals.css. */
const SCROLL_PADDING = "feed-scroll-padding";

const STATE_CARD = cn(SURFACE, "flex flex-col gap-2 rounded-[14px] p-6");

export function FeedApp({
  feed,
  firstName,
  signOutAction,
}: {
  feed: Feed;
  firstName: string | null;
  signOutAction: () => void | Promise<void>;
}) {
  const [chosen, setFilters] = useState<FeedFilters>(NO_FILTERS);
  const heading = useRef<HTMLHeadingElement>(null);
  const retryFocused = useRef(false);
  const { companies, stories, generatedAt, unavailable, hasMore } = feed;

  // Paused companies are in the sidebar only: no chip, panel row or match.
  const shownCompanies = useMemo(
    () => companies.filter((c) => c.shown),
    [companies],
  );

  const sources = useMemo(() => sourcesOf(stories), [stories]);
  // State outlives a hidden route (Activity) while the feed can change, so a
  // choice the feed no longer has counts as none.
  const filters = useMemo<FeedFilters>(
    () => ({
      ...chosen,
      ticker: shownCompanies.some((c) => c.ticker === chosen.ticker)
        ? chosen.ticker
        : null,
      source: sources.find((source) => source === chosen.source) ?? null,
    }),
    [chosen, shownCompanies, sources],
  );
  const shown = useMemo(
    () => filterStories(stories, shownCompanies, filters, generatedAt),
    [stories, shownCompanies, filters, generatedAt],
  );

  // Keeps a focused element clear of the sticky header and the phone tab bar.
  // A layout effect, so a route hidden by Activity drops it too.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add(SCROLL_PADDING);
    return () => root.classList.remove(SCROLL_PADDING);
  }, []);

  // A retry that works removes its button, which may have had focus. React
  // sends no blur for an element it removes, so the ref still says so.
  useLayoutEffect(() => {
    if (unavailable || !retryFocused.current) return;
    retryFocused.current = false;
    heading.current?.focus();
  }, [unavailable]);
  // Forgotten while Activity hides the route.
  useLayoutEffect(
    () => () => {
      retryFocused.current = false;
    },
    [],
  );

  const hasCompanies = companies.length > 0;
  // An unavailable feed has no stories either.
  const hasStories = stories.length > 0;

  function clearFilters() {
    setFilters(NO_FILTERS);
    // The button that had focus is about to go.
    heading.current?.focus();
  }

  return (
    <ComingSoonProvider fallbackRef={heading}>
      <AppHeader
        query={filters.query}
        onQueryChange={(query) => setFilters({ ...filters, query })}
        firstName={firstName}
        signOutAction={signOutAction}
      />
      <div className="flex">
        <Sidebar companies={companies} firstName={firstName} />
        <main className="min-w-0 flex-1 px-5 pt-6 pb-[calc(4.125rem+env(safe-area-inset-bottom)+2rem)] md:px-10 md:pt-8 md:pb-12">
          <div className="mx-auto grid w-full max-w-[600px] gap-y-6 md:max-w-[680px] xl:max-w-[1100px] xl:grid-cols-[minmax(0,680px)_390px] xl:grid-rows-[auto_1fr] xl:gap-x-[30px]">
            <div className="flex min-w-0 flex-col gap-4 xl:col-start-1">
              <div className="flex flex-col gap-1.5">
                <h1
                  ref={heading}
                  tabIndex={-1}
                  className={cn(
                    FOCUS_RING,
                    "rounded-sm text-[1.4375rem] font-bold md:text-[1.75rem]",
                  )}
                >
                  News for your watchlist
                </h1>
                <p className="hidden text-xs text-muted-foreground md:block">
                  Company coverage, grouped and ordered by publication time.
                </p>
                <p className="text-xs text-muted-foreground md:hidden">
                  Coverage around your followed companies.
                </p>
              </div>
              {hasStories && (
                <>
                  <FeedFilterBar
                    companies={shownCompanies}
                    sources={sources}
                    filters={filters}
                    onChange={setFilters}
                  />
                  <p className="hidden text-[0.6875rem] font-semibold text-muted-foreground md:block">
                    Newest first
                  </p>
                </>
              )}
            </div>

            <div className="min-w-0 xl:col-start-1">
              {!hasCompanies ? (
                <section aria-labelledby="feed-empty" className={STATE_CARD}>
                  <h2 id="feed-empty" className="text-base font-bold">
                    No companies yet
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Add companies to your watchlist and their news will appear
                    here.
                  </p>
                  <Link
                    href="/watchlist"
                    className={cn(TEXT_LINK, FOCUS_RING, "rounded-sm text-sm")}
                  >
                    Add companies
                  </Link>
                </section>
              ) : unavailable ? (
                <section
                  aria-labelledby="feed-unavailable"
                  className={cn(STATE_CARD, "items-start")}
                  // The retry button is all that can take focus in here.
                  onFocus={() => {
                    retryFocused.current = true;
                  }}
                  onBlur={(event) => {
                    // Still the active element: the window lost focus, not
                    // the button.
                    if (document.activeElement === event.target) return;
                    retryFocused.current = false;
                  }}
                >
                  <h2 id="feed-unavailable" className="text-base font-bold">
                    We couldn&apos;t load your news
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    The news service didn&apos;t respond. Try again in a moment.
                  </p>
                  <RetryButton />
                </section>
              ) : !hasStories ? (
                <section aria-labelledby="feed-none" className={STATE_CARD}>
                  <h2 id="feed-none" className="text-base font-bold">
                    No stories yet
                  </h2>
                  {shownCompanies.length === 0 ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        All your companies are paused. Turn one on in your
                        watchlist to see its news.
                      </p>
                      <Link
                        href="/watchlist"
                        className={cn(
                          TEXT_LINK,
                          FOCUS_RING,
                          "rounded-sm text-sm",
                        )}
                      >
                        Open your watchlist
                      </Link>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nothing has been published for your watchlist recently.
                    </p>
                  )}
                </section>
              ) : shown.length === 0 ? (
                <section
                  aria-labelledby="feed-no-match"
                  className={cn(STATE_CARD, "items-start")}
                >
                  <h2 id="feed-no-match" className="text-base font-bold">
                    No stories match these filters
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Try another company, time range, source or search.
                  </p>
                  <Button
                    variant="outline"
                    className="mt-2"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                </section>
              ) : (
                <ul aria-label="Stories" className="flex flex-col gap-4">
                  {shown.map((story) => (
                    <li key={story.id}>
                      <StoryCard story={story} />
                    </li>
                  ))}
                </ul>
              )}
              {hasMore && hasStories && (
                <p className="mt-4 text-xs text-muted-foreground">
                  Showing the newest 100 stories. Filters and search cover only
                  these.
                </p>
              )}
              {/* Mounted while unavailable too, but empty: a region that
                  arrives with its text in it is usually not announced. */}
              {hasCompanies && (
                <p aria-live="polite" className="sr-only">
                  {!unavailable &&
                    (shown.length === 1
                      ? "1 story shown"
                      : `${shown.length} stories shown`)}
                </p>
              )}
            </div>

            {/* Below `xl` its children join the column under the stories; from
                `xl` it is the right-hand column, spanning every row. */}
            {/* With none shown there are no tickers or sources to talk about. */}
            {shownCompanies.length > 0 && (
              <div className="contents xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-10 xl:self-start">
                <ContextPanel companies={shownCompanies} />
                <ReportMismatch />
              </div>
            )}
          </div>
        </main>
      </div>
      <TabBar />
    </ComingSoonProvider>
  );
}

function ReportMismatch() {
  const comingSoon = useComingSoon();
  return (
    <button
      type="button"
      onClick={() => comingSoon("Mismatch reporting")}
      className={cn(TEXT_LINK, FOCUS_RING, "-my-1 rounded-sm py-1 text-xs")}
    >
      Report a ticker mismatch
    </button>
  );
}
