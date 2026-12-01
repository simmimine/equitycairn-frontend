export type Company = {
  ticker: string;
  name: string | null;
  /** False when paused: listed in the sidebar, but not in the feed. */
  shown: boolean;
};

export type Story = {
  id: string;
  /** Shown companies only, in watchlist spelling and order; never empty. */
  tickers: string[];
  headline: string;
  publisher: string;
  kind: "news" | "filing";
  /** ISO 8601, UTC. */
  publishedAt: string;
  coverageCount: number;
  /**
   * Absolute http(s) URL of the original story. Anything else (`javascript:`,
   * `data:`, relative) is not linked; see `webLink`.
   */
  originalUrl: string;
  /** The credit the source requires wherever its story is shown. */
  attribution: string;
  /** Published under 60 minutes before the feed's `generatedAt`. */
  isNew: boolean;
};

export type Feed = {
  companies: Company[];
  stories: Story[];
  generatedAt: string;
  /** The news could not be loaded; `stories` is empty. */
  unavailable: boolean;
  /** There are older stories than the ones here. */
  hasMore: boolean;
};

export type TimeRange = "any" | "24h" | "7d" | "30d";

export type FeedFilters = {
  /** null = All */
  ticker: string | null;
  time: TimeRange;
  /** null = Any source */
  source: string | null;
  query: string;
};

export const NO_FILTERS: FeedFilters = {
  ticker: null,
  time: "any",
  source: null,
  query: "",
};
