# Watchlist Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/watchlist` lets a signed-in user see, add, pause (show in feed) and remove watchlist companies, backed by Supabase; paused companies drop out of `/feed`.

**Architecture:** One migration adds `watchlist_items.show_in_feed`. A small store plus three server actions (session re-checked, session client so RLS applies) do the writes. `/watchlist` is a server page that loads the list and renders a client component with optimistic updates. The feed reads `show_in_feed` so stories and filter chips use only shown companies, while the sidebar lists paused ones dimmed.

**Tech Stack:** Next 16 (read `node_modules/next/dist/docs/`), React 19, Supabase (`@supabase/ssr` session client), shadcn/ui + existing theme tokens, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-watchlist-page-design.md` (binding; read it fully first)

## Global Constraints

- pnpm only, no new dependencies. AGENTS.md applies: this is not the Next.js you know, read the relevant guide in `node_modules/next/dist/docs/` before Next-specific code.
- Every server action: `getUser()` check first (`unauthenticated`), validate input, write through the session client (never the service/secret client), `revalidatePath("/feed")` and `revalidatePath("/watchlist")`, return a short error code, never a raw database message. Never log tickers with user ids or emails.
- Tickers: `^[A-Z.]{1,6}$`, normalised with one shared `normalizeTicker` (trim + uppercase) in `src/lib/onboarding/schema.ts`, used by the client field, the action and `parseTickers`.
- The add field is single-ticker only.
- Text never below 11px, sizes in rem as the existing feed does; layout holds 320px–2560px, light and dark, keyboard operable. Reuse the feed's tokens and shadcn components; look at `src/components/feed/*` (sidebar, tab-bar, app-header, styles.ts) for the existing look.
- Match the existing code style and test patterns (colocated `*.test.ts(x)`, mocked Supabase client as in `src/lib/onboarding/store.test.ts`).
- Checks before every commit: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`.
- Commit per task with a conventional message (`feat:`, `test:`, `fix:`), no unrelated files.

## Review Focus

1. A user can only ever read or change their own rows; only `show_in_feed` is updatable.
2. Lower-case or padded input never reaches the database; the server normalises again.
3. Paused or removed company never produces stories; an all-paused or empty list never asks the news API (it treats "no tickers" as everyone).
4. Optimistic changes roll back with a message on failure; nothing is shown as saved when it was not.
5. Sidebar still lists paused companies (dimmed, with accessible "paused" text).

## Design reference (Penpot "Watchlist page · Desktop + Mobile")

- Desktop 1440: feed header and sidebar ("Watchlist" item highlighted, between News feed and Saved stories); content column from x=300: heading "Your watchlist" (28px bold), line "The companies you follow. Your news feed is built from these tickers.", add field (560 × 44, radius 11, search icon, placeholder "Add a company or ticker") with "+ Add" primary button (108 × 44) beside it; label row "FOLLOWING · n" left and "PAUSED · n" right (10px bold, uppercase, muted); row cards (680 wide, 76 high, radius 14, 1px border): initial marker (32 circle), ticker (14 bold), company name or "Name unavailable" (11 muted), then "In feed" switch (34 × 20) with visible label, then an outlined "Remove" button (90 × 32, radius 9) at the right edge; below, centred muted text "Add another company to widen your feed" (no box); right column (380 wide): card "How your watchlist works" with Companies followed / Paused from feed counts and "View news feed →" link, and card "Suggested companies" with "+ TICKER" chips.
- Mobile 390: feed mobile header, title (23px), subtitle "Companies you follow. Your feed is built from these.", add field (full width, 44), label row, rows (350 wide, 72 high): marker, ticker + company, then switch (no visible label) and Remove button at the right edge, same order as desktop; text "Add another company to widen your feed"; "SUGGESTED" label with chips; bottom tab bar with Watchlist active.

### Task 1: Migration and shared ticker normaliser

**Files:** create `supabase/migrations/<timestamp>_watchlist_show_in_feed.sql`; modify `src/lib/onboarding/schema.ts` and `schema.test.ts`.

- [ ] Add the migration exactly as in the spec's Data section (`show_in_feed boolean not null default true`, `grant update (show_in_feed)`, `watchlist_update_own` policy with `using` and `with check` on the user's own rows). Name it with a timestamp later than `20261126000000`.
- [ ] Export `normalizeTicker(input: unknown): string` from `schema.ts` (non-strings give `""`; otherwise trim + uppercase) and make `parseTickers` use it. Export the `TICKER` pattern's validity check as `isValidTicker(ticker: string): boolean`.
- [ ] Tests first: normalise `" aapl "`, `"brk.b"`, non-strings, empty; `isValidTicker` for `AAPL`, `BRK.B`, `BRK-B` (no), `AAPL1` (no), `ABCDEFG` (no), `""` (no); `parseTickers` behaviour unchanged.
- [ ] Apply the migration to a Supabase **branch** or local database only if one is already configured for this repo; never apply it to production. If none is available, state that in the report and leave verification to the Playwright task's notes.
- [ ] Run the checks and commit.

### Task 2: Watchlist store and server actions

**Files:** create `src/lib/watchlist/store.ts`, `src/lib/watchlist/store.test.ts`, `src/app/actions/watchlist.ts`, `src/app/actions/watchlist.test.ts`. Modify `src/lib/onboarding/store.ts` only if `getProfile` must also expose `showInFeed` (see Task 3).

- [ ] Store (session client, as `src/lib/onboarding/store.ts` does): `listWatchlist(userId): Promise<{ ticker: string; showInFeed: boolean }[]>` ordered by `created_at` ascending; `addTicker(userId, ticker)` (insert; a unique-violation maps to `"already_followed"`, the cap trigger's "limited to 50" error maps to `"too_many"`); `setShowInFeed(userId, ticker, show)`; `removeTicker(userId, ticker)`. Use `check()`-style error handling like the existing store; never leak raw messages.
- [ ] Actions in `src/app/actions/watchlist.ts` per the spec's Server table: `addTickerAction(ticker)`, `setShowInFeedAction(ticker, show)`, `removeTickerAction(ticker)`. Each returns `{ ok: true }` or `{ ok: false, error }` with codes `unauthenticated | invalid | already_followed | too_many | server_error`. `addTickerAction` normalises then validates; a multi-ticker or empty string is `invalid`. The other two validate the ticker too. All call `revalidatePath` for `/feed` and `/watchlist` on success. Follow the try/catch shape of `src/app/actions/settings.ts`.
- [ ] Tests first for the store (mock client, as in the existing store tests) and each action: unauthenticated, invalid (empty, `"aapl msft"`, `"AAPL1"`), lower-case input stored upper-case, duplicate, cap, server error, success.
- [ ] Run the checks and commit.

### Task 3: Feed uses show_in_feed; sidebar dims paused companies

**Files:** modify `src/lib/onboarding/store.ts` (`getProfile`), `src/app/feed/feed-content.tsx`, `src/lib/feed/get-feed.ts` and its types, `src/components/feed/sidebar.tsx`, `feed-app.tsx`, filters/ticker-chip components as needed, and their tests.

- [ ] Make the feed's watchlist data carry `showInFeed` per company (extend `getProfile`/profile type or add a feed-side read through the Task 2 `listWatchlist`; choose the smaller change and keep onboarding's `tickers` consumers working).
- [ ] `getFeed` (or its caller) requests stories only for shown tickers; no shown tickers means no news request (existing empty-watchlist behaviour). `Feed.companies` still lists all companies with a `shown` flag so the sidebar can dim paused ones. The ticker filter chips and the story/ticker matching use only shown companies.
- [ ] Sidebar "Your watchlist": paused companies stay listed, dimmed (muted text and marker, no active styling) with visually hidden text "paused". The sidebar's "Manage" link and the Watchlist tab in `tab-bar.tsx` now navigate to `/watchlist` instead of calling `comingSoon`. The "News feed" nav stays on `/feed`. Update the existing tests for these components.
- [ ] Tests first: all paused → no news request and "no stories yet"; mixed → request has only shown tickers; chips omit paused; sidebar shows paused dimmed with the hidden text; Manage and the Watchlist tab link to `/watchlist`.
- [ ] Run the checks and commit.

### Task 4: The /watchlist page

**Files:** create `src/app/watchlist/page.tsx`, `src/app/watchlist/watchlist-content.tsx` (server: `requireUser`, onboarding redirect like the feed, load companies), `src/components/watchlist/*` (client UI and colocated tests); reuse or extend the feed's header, sidebar and tab bar so "Watchlist" is the active item (add an `active` prop rather than copying them). Add `src/app/e2e-watchlist/{page,harness}.tsx` modelled on `src/app/e2e-settings` so Playwright can drive the page with fake actions.

- [ ] Implement the page as in the Design reference and the spec's Behaviour section: the add field (upper-cases as typed and on paste via the change handler, `autoCapitalize="characters"`, `autoCorrect="off"`, `spellCheck={false}`, `maxLength={6}`, `autoComplete="off"`, Enter submits, empty submit shows its message without a request), row list with switch (`role="switch"`, `aria-checked`, accessible name `In feed, <ticker>`) and Remove (`aria-label="Remove <ticker>"`), counts "FOLLOWING · n" and "PAUSED · n", suggestions (up to four from `POPULAR_COMPANIES` not already followed; one tap adds), the centred "Add another company to widen your feed" text (empty state "You're not following any companies yet" with no companies), desktop side cards, mobile layout, company name via `companyName(ticker)` else the muted hint "Name unavailable".
- [ ] Behaviour: optimistic updates with rollback and the exact inline messages from the spec ("Enter a ticker, for example AAPL.", "Tickers are 1–6 letters, like AAPL or BRK.B.", "AAPL is already on your watchlist.", "Your watchlist is limited to 50 companies.", "Couldn't add AAPL. Try again." with the value kept, "Couldn't update AAPL. Try again.", "Couldn't remove AAPL. Try again."); a row ignores a second click while its own request is in flight; polite live-region announcement on remove; focus moves to the next row's Remove button after remove, else the add field; the field clears and keeps focus after a successful add; `unauthenticated` sends the user to `/login`; the field's errors use `aria-describedby`.
- [ ] Wire the three actions from Task 2 (injectable as props for the harness, as the settings page does).
- [ ] Tests first (Testing Library): upper-casing of typed and pasted text, every error message, rollback on failed toggle and remove, counts, suggestions list and add-by-chip, hint for unknown tickers, switch and button accessible names.
- [ ] Run the checks, run the page in the dev server and visually check desktop (1440) and mobile (390) in light and dark against the design (Penpot MCP may be available; otherwise rely on the Design reference), then commit.

### Task 5: Playwright coverage

**Files:** create `e2e/watchlist.spec.ts`; modify `e2e/feed.spec.ts` or the fake news server only if needed.

- [ ] Using the fake-actions harness route from Task 4 (and the existing helpers in `e2e/helpers.ts`, including `isMobile`), cover: typing `aapl` shows `AAPL` and adds it; an invalid ticker and a duplicate show their messages; toggling a company updates "PAUSED · n"; Remove deletes the row; desktop and mobile layouts, light and dark.
- [ ] Cover the feed side with the existing fake news server and e2e feed harness: a paused company's stories vanish, its chip is gone and the sidebar shows it dimmed; the Manage link and the Watchlist tab open `/watchlist`.
- [ ] Follow the repo's e2e conventions (`E2E_REUSE_SERVER` is opt-in; do not rely on a running server). Run `pnpm test:e2e` for the new and existing feed specs and report the result. If Playwright cannot run in this environment, say so plainly and do not claim it passed.
- [ ] Run the checks and commit.
