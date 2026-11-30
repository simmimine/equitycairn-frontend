import "server-only";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

const TIMEOUT_MS = 8000;
const PAGE_SIZE = 100;
const KINDS = [
  "publisher_report",
  "company_release",
  "regulatory_filing",
  "exchange_notice",
] as const;

export type NewsStory = {
  id: string;
  headline: string;
  publisher: string;
  kind: (typeof KINDS)[number];
  url: string;
  publishedAt: string; // normalised with toISOString()
  attribution: string;
  tickers: { ticker: string; company: string }[]; // API spelling
  coverageCount: number;
};

export type NewsPage = {
  stories: NewsStory[];
  hasMore: boolean;
  generatedAt: string;
};

/** The message names the cause and is safe to log: it never holds the key. */
export class NewsApiError extends Error {
  override name = "NewsApiError";
}

const time = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString());

const envelopeSchema = z.object({
  data: z.array(z.unknown()),
  next_cursor: z.string().nullable(),
  generated_at: time,
});

const storySchema = z
  .object({
    id: z.string().min(1),
    headline: z.string().min(1),
    publisher: z.string().min(1),
    kind: z.enum(KINDS),
    // Rendered as a link, so web addresses only.
    url: z.url({ protocol: /^https?$/ }),
    published_at: time,
    source: z.object({ attribution: z.string().min(1) }),
    tickers: z.array(z.object({ ticker: z.string(), company: z.string() })),
    coverage_count: z.number().int().min(1).default(1),
  })
  .transform((story): NewsStory => ({
    id: story.id,
    headline: story.headline,
    publisher: story.publisher,
    kind: story.kind,
    url: story.url,
    publishedAt: story.published_at,
    attribution: story.source.attribution,
    tickers: story.tickers,
    coverageCount: story.coverage_count,
  }));

function setting(name: "NEWS_API_URL" | "NEWS_API_KEY"): string {
  const value = process.env[name];
  if (!value) throw new NewsApiError(`news API: ${name} is not set`);
  return value;
}

function newsUrl(base: string, tickers: string[]): string {
  const url = URL.parse(base);
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new NewsApiError("news API: NEWS_API_URL is not an http(s) URL");
  }
  const path = url.pathname.replace(/\/+$/, "");
  // Built by hand: URLSearchParams would escape the commas.
  const list = tickers.map(encodeURIComponent).join(",");
  return `${url.origin}${path}/v1/news?tickers=${list}&limit=${PAGE_SIZE}`;
}

// Only the error's name: fetch messages can quote the URL or the key header.
function failed(stage: string, error: unknown): NewsApiError {
  // Next's own interrupts (a prerender ending rejects fetch) must pass through.
  unstable_rethrow(error);
  const name = error instanceof Error ? error.name : "unknown error";
  return new NewsApiError(`news API: ${stage} failed: ${name}`);
}

async function statusError(res: Response, key: string): Promise<NewsApiError> {
  const body: unknown = await res.json().catch(() => null);
  const parsed = z
    .object({ request_id: z.string().regex(/^[\w.-]{1,128}$/) })
    .safeParse(body);
  const id = parsed.success ? parsed.data.request_id : "";
  const suffix = id && !id.includes(key) ? ` (request_id ${id})` : "";
  return new NewsApiError(`news API: HTTP ${res.status}${suffix}`);
}

/** Newest stories for `tickers` (API spelling, 1 to 50). Throws NewsApiError. */
export async function listNews(tickers: string[]): Promise<NewsPage> {
  const base = setting("NEWS_API_URL");
  const key = setting("NEWS_API_KEY");
  const url = newsUrl(base, tickers);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw failed("request", error);
  }
  if (!res.ok) throw await statusError(res, key);

  let body: unknown;
  try {
    body = await res.json();
  } catch (error) {
    throw failed("reading the reply", error);
  }

  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) {
    throw new NewsApiError("news API: the reply is not a story list");
  }

  const stories = new Map<string, NewsStory>();
  let invalid = 0;
  for (const item of envelope.data.data) {
    const story = storySchema.safeParse(item);
    if (!story.success) invalid++;
    else if (!stories.has(story.data.id)) {
      stories.set(story.data.id, story.data);
    }
  }
  // The count only: a story's content does not belong in the log.
  if (invalid > 0) {
    const noun = invalid === 1 ? "story" : "stories";
    console.warn(`news API: skipped ${invalid} invalid ${noun}`);
    // Nothing usable is a fault, not an empty feed.
    if (stories.size === 0) {
      throw new NewsApiError("news API: the reply has no valid stories");
    }
  }

  return {
    stories: [...stories.values()],
    hasMore: envelope.data.next_cursor !== null,
    generatedAt: envelope.data.generated_at,
  };
}
