# News Feed Backend Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/feed` shows real stories from `equitycairn-news-backend`.

**Architecture:** A server-only client calls `GET /v1/news` and validates the reply with zod. `getFeed` maps it to the UI's `Feed` and never throws. Filtering stays in the browser. Playwright runs a fake news server.

**Tech Stack:** Next 16.4.6 (cacheComponents), React 19, zod 4, Vitest 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-news-feed-backend-design.md`
**API contract:** `/home/simeon/code/EquityCairn/equitycairn-news-backend/docs/openapi.json` (read only; never edit that repo)

## Global Constraints

- Use pnpm, never npm. No new dependencies.
- This is not the Next.js you know: read the relevant guide in `node_modules/next/dist/docs/` before writing code (AGENTS.md).
- Settings are `NEWS_API_URL` and `NEWS_API_KEY`: server only, never `NEXT_PUBLIC_`, never logged, never sent to the browser. Never print or commit values from `.env.local`.
- One request per feed render: `limit=100`, `cache: "no-store"`, no paging.
- Text is never below 11px; sizes in rem, as the existing feed does. Layout must hold from 320px to 2560px.
- Checks: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`.

## Review Focus

1. Empty watchlist: no request at all (the API treats no `tickers` as all companies).
2. One malformed story in a reply: it is dropped, the rest show.
3. Backend hangs: the request is aborted after 8s and the page shows "couldn't load".
4. `BRK.B` is requested as `BRK-B` and shown as `BRK.B`.
5. Long headline, publisher, credit or many tickers on a 320px screen: no sideways scroll.

---

### Task 1: News API client

**Files:**

- Create: `src/lib/news/client.ts`
- Test: `src/lib/news/client.test.ts`

**Interfaces:**

- Produces:

```ts
export type NewsStory = {
  id: string;
  headline: string;
  publisher: string;
  kind:
    | "publisher_report"
    | "company_release"
    | "regulatory_filing"
    | "exchange_notice";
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
/** Newest stories for `tickers` (API spelling, 1 to 50). Throws NewsApiError. */
export async function listNews(tickers: string[]): Promise<NewsPage>;
export class NewsApiError extends Error {}
```

Behaviour: `import "server-only"`. Request `GET <NEWS_API_URL>/v1/news?tickers=A,B&limit=100` (a path prefix and a trailing slash in the base URL both work), headers `Authorization: Bearer <NEWS_API_KEY>` and `Accept: application/json`, `cache: "no-store"`, `redirect: "error"`, `signal: AbortSignal.timeout(8000)`. Read env at call time. `NewsApiError` messages name the cause (missing setting, HTTP status and the reply's `request_id` if present, error name for network/timeout/bad JSON) and never contain the key. The envelope (`data` array, `next_cursor` string or null, `generated_at` time) must be valid or it throws; each story is validated on its own and invalid ones are skipped with a count-only warning (all invalid in a non-empty reply throws) (`source.attribution` is required; missing `coverage_count` counts as 1; `published_at` must parse). Duplicate ids keep the first. Order is kept.

- [ ] **Step 1: Write failing tests** (mock `fetch` with `vi.stubGlobal`, env with `vi.stubEnv`): sends the exact URL and Bearer header with `cache: "no-store"`; maps a story; `hasMore` true only for a non-null cursor; accepts Go times such as `2026-11-29T10:00:00.123456789Z`; skips a malformed story and keeps the rest; drops duplicate ids; throws `NewsApiError` for missing URL, missing key (no fetch made), 401, 429, 500, network rejection, timeout, non-JSON body, bad envelope; no error message contains the key.
- [ ] **Step 2: Run** `pnpm test src/lib/news` — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests, `pnpm typecheck`, `pnpm lint` — expect PASS.
- [ ] **Step 5: Commit** `feat: add the news API client`.

### Task 2: Show real stories in the feed

**Files:**

- Modify: `src/lib/feed/{types,get-feed,filter,format}.ts`, `src/app/feed/feed-content.tsx`, `src/components/feed/{feed-app,story-card}.tsx`, `src/app/e2e-feed/page.tsx`, and any component the type change touches
- Create: `src/components/feed/retry-button.tsx`, `src/test-utils/feed-fixtures.ts`
- Test: the matching `*.test.ts(x)` files

**Interfaces:**

- Consumes: Task 1's `listNews`, `NewsStory`, `NewsApiError`.
- Produces:

```ts
export type Story = {
  id: string;
  tickers: string[]; // followed tickers only, watchlist spelling and order, never empty
  headline: string;
  publisher: string;
  kind: "news" | "filing"; // regulatory_filing => filing, all else news
  publishedAt: string;
  coverageCount: number;
  originalUrl: string;
  attribution: string;
  isNew: boolean; // published under 60 minutes before generatedAt
};
export type Feed = {
  companies: Company[];
  stories: Story[];
  generatedAt: string;
  unavailable: boolean;
  hasMore: boolean;
};
export async function getFeed(tickers: string[]): Promise<Feed>;
```

`getFeed` rules: no tickers => no call, empty feed. At most 50. Request spelling is `.` => `-`; replies are mapped back through the watchlist. A story with no followed ticker is dropped. Company name is `companyName(ticker)`, else the API's non-empty `company`, else null. `generatedAt` is the API's. On `NewsApiError`: `console.error` the message, return the companies with `stories: []`, `unavailable: true`, `hasMore: false`, `generatedAt` now. Other errors are not caught. `src/lib/feed/get-feed.ts` gets `import "server-only"`; all mock sample data is deleted.

UI rules:

- Ticker filter matches any of `story.tickers`; search matches headline, publisher, any ticker and its company name.
- Card: one `TickerChip` per ticker (wrapping); no SAMPLE badge; `attribution` shown as muted `text-xs`, wrapping (`break-words`).
- `coverageLabel`: filing => `Filed document · original link`; count 1 => `1 source link`; else `N reports grouped`.
- Delete the "Example items" label and "Example content only · …" note. Keep "Newest first".
- `unavailable`: card headed `We couldn't load your news`, text `The news service didn't respond. Try again in a moment.`, button `Try again` (`RetryButton`: `useRouter().refresh()` inside `useTransition`, disabled while pending). No filter bar and no "stories shown" live text.
- Available, followed companies, zero stories: card headed `No stories yet`, text `Nothing has been published for your watchlist recently.` No filter bar.
- `hasMore` with stories: below the list, `Showing the newest 100 stories. Filters and search cover only these.`
- Existing "No companies yet" and "No stories match these filters" states are unchanged.
- `e2e-feed/page.tsx` calls `getFeed(tickers)`; update its comments and `feed-content.tsx`'s.
- `src/test-utils/feed-fixtures.ts` exports `makeStory(overrides?: Partial<Story>): Story` and `makeFeed(overrides?: Partial<Feed>): Feed` for tests that used the mock.

- [ ] **Step 1: Write failing tests** for every rule above, including Review Focus 1, 2 (via `getFeed` on a mocked `listNews`), and 4; and that a `FeedContent` render with `listNews` rejecting `NewsApiError` shows the couldn't-load card with the watchlist still in the sidebar.
- [ ] **Step 2: Run** `pnpm test` — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — expect PASS.
- [ ] **Step 5: Commit** `feat: show real news on the feed page`.

### Task 3: Playwright against a fake news server, and docs

**Files:**

- Create: `e2e/fake-news-api.mjs`
- Modify: `playwright.config.ts`, `e2e/feed.spec.ts`, `e2e/feed-breakpoints.spec.ts`, any other spec the change breaks, `.env.example`, `README.md`

**Interfaces:**

- Consumes: Task 2's UI copy and states; `/e2e-feed?tickers=…&name=…`.
- Produces: fake server on `127.0.0.1:${E2E_NEWS_PORT || 3101}`.

Fake server (plain `node:http`, no dependencies): `GET /readyz` => 200. `GET /v1/news` => 401 unless the header is exactly `Bearer e2e-news-key`; 400 for a ticker outside `^[A-Za-z0-9.-]{1,12}$`, more than 50, or `limit` outside 1–100; replies follow the OpenAPI `StoryList` shape, `generated_at` fixed at `2026-11-25T12:00:00Z`, newest first. Each requested ticker gets one latest and one older story, with the same headlines, publishers, ages and counts as the deleted mock (see `git show main:src/lib/feed/get-feed.ts`), so the existing counts (6 stories; 24h 3, 7d 4, 30d 5) hold. Special tickers: `DOWN` anywhere => 500; `NONE` => no stories; `MORE` => non-null `next_cursor`; `BRK-B` => a story; `LONG` => very long unbroken headline, publisher and attribution, tagged with every requested ticker.

Playwright config: `webServer` becomes two entries (fake server first, ready at `/readyz`); the Next one gets `NEWS_API_URL` pointing at it and `NEWS_API_KEY: "e2e-news-key"` (these override `.env.local`).

- [ ] **Step 1: Update specs first:** new copy (`3 reports grouped`, `1 source link`, attribution on cards, no SAMPLE or example notes); new tests for couldn't-load (`?tickers=DOWN`, Try again present and focusable), no stories (`NONE`), newest-100 note (`MORE`, and absent by default), `BRK.B` shown with a story, `LONG` with no sideways scroll at 320px; each also asserts no console errors, and the page HTML never contains `e2e-news-key`.
- [ ] **Step 2: Run** `pnpm test:e2e e2e/feed.spec.ts` — expect FAIL.
- [ ] **Step 3: Add the fake server and config.**
- [ ] **Step 4: Run** `pnpm test:e2e` (whole suite, both projects) — expect PASS. Report any failure with its output.
- [ ] **Step 5: Document** both settings in `.env.example` (comment: key from `newsd apikey new web` in the backend; local URL `http://127.0.0.1:8080`) and in `README.md` where settings are described, plus the backend's ticker-coverage limit.
- [ ] **Step 6: Run** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`; **commit** `test: run the feed end to end against a fake news server`.
