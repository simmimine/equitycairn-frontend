# Watchlist page

Status: approved by the owner on 2026-12-01 (open questions resolved below).
Design: Penpot section "Watchlist page · Desktop + Mobile" (four boards: desktop 1440 × 1000 and
mobile 390 × 844, light and dark).

## Intent

Let a signed-in user manage the companies they follow: see them, add one, pause or resume its
stories in the news feed, and remove it. Replaces the feed's "Watchlist" tab and "Manage" link,
which today only show a "coming soon" notice.

## Goals

- `/watchlist` lists the user's companies from Supabase (`watchlist_items`), each with a
  "show in feed" switch and a Remove button.
- Adding a ticker saves it to Supabase. Whatever the user types is turned into capitals.
- The switch is saved to Supabase and decides whether the company's stories appear in `/feed`.
- Following and Paused counts, and the side summary, always match the list.
- Unit tests and Playwright tests cover it (see Testing).

## Non-goals

- Company search, name lookup or ticker verification against a market-data source.
- Adding several tickers in one go (onboarding already does that).
- Reordering, groups, alerts, per-company notification settings.
- An undo for Remove.
- Changing the news backend repository.

## Anti-goals

- A paused or removed company still showing stories in the feed.
- An empty or fully paused watchlist showing every company's news (the news API reads "no
  tickers" as everyone; `getFeed` already avoids asking, keep it that way).
- One user reading or changing another user's rows.
- A lower-case or padded ticker reaching the database.
- The page showing a change as saved when it was not.

## Constraints

- Next.js 16: read `node_modules/next/dist/docs/` before any Next-specific code. pnpm.
- shadcn components and the existing theme tokens; text never below 11px; phone to wide
  desktop, light and dark, keyboard operable.
- Every server action re-checks the session and validates its input; the proxy is not a
  security boundary. Never log tickers together with user ids or emails.
- Match the Penpot boards; where the code differs from them, the design wins unless this spec
  says otherwise.

## Data

`watchlist_items` already exists (`user_id`, `ticker`, `created_at`; primary key
`(user_id, ticker)`; ticker check `^[A-Z.]{1,6}$`; owner-only RLS for select, insert, delete; a
trigger caps a user at 50). New migration:

```sql
alter table public.watchlist_items
  add column show_in_feed boolean not null default true;

-- Only this column may be changed, and only on the user's own rows.
grant update (show_in_feed) on table public.watchlist_items to authenticated;

create policy watchlist_update_own on public.watchlist_items
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
```

- Existing rows, and rows written by onboarding (`saveWatchlist`), default to shown. Onboarding
  code needs no change.
- Companies are listed by `created_at` ascending, so a new one lands at the bottom.
- Company names come from `companyName(ticker)`; a ticker we have no name for shows the hint
  "Name unavailable" in the company-name line (same muted style).

## Behaviour

### Page

- Desktop: the header and sidebar of the feed, with "Watchlist" highlighted. Mobile: the feed
  header and bottom tab bar, "Watchlist" active. The sidebar's "Manage" link and the tab go here
  instead of showing "coming soon".
- Heading "Your watchlist" and the line "The companies you follow. Your news feed is built from
  these tickers."
- **Add field** with a "+ Add" button. Enter submits.
- **List label** "FOLLOWING · n" on the left and "PAUSED · n" on the right, counted from the
  list. n is the number of companies, paused is the number with the switch off.
- **Row:** marker with the initial, ticker, company name, "In feed" switch (visible label on
  desktop only, the switch keeps an accessible name `In feed, <ticker>` everywhere), Remove
  button. Mobile row order is switch then Remove at the right edge, as on desktop.
- Under the list, the text "Add another company to widen your feed" (no box). With no
  companies, it becomes the empty state: "You're not following any companies yet", and the feed
  shows its existing "no stories yet" state.
- **Desktop side column:** "How your watchlist works" (Companies followed, Paused from feed,
  "View news feed →" link to `/feed`) and "Suggested companies". Mobile shows only the
  "Suggested" chips, below the list.
- **Suggestions:** up to four companies from `POPULAR_COMPANIES` that the user is not already
  following. A chip adds it with one tap and then disappears. No suggestions left hides the
  card or row.

### Adding a ticker

- The field turns what is typed into capitals as it is typed (`value.toUpperCase()` in the
  change handler, so the stored state is upper case, not just the look). A CSS `uppercase`
  alone is not enough because the submitted value would stay lower case. Also set
  `autoCapitalize="characters"`, `autoCorrect="off"`, `spellCheck={false}`, `maxLength={6}`
  (the longest allowed ticker), and `autoComplete="off"`.
- Whitespace around the input is dropped. Pasted text such as `aapl` becomes `AAPL`.
- One shared `normalizeTicker(input)` (trim, upper case) in `src/lib/onboarding/schema.ts`, used
  by the field, the server action and `parseTickers`, so the rule exists once. The server
  normalises again; it never trusts the browser.
- Valid means `^[A-Z.]{1,6}$` (so `BRK.B` is fine, digits are not, same as onboarding).
- Outcomes, each with an inline message under the field:
  - empty: "Enter a ticker, for example AAPL." (no request sent)
  - invalid: "Tickers are 1–6 letters, like AAPL or BRK.B."
  - already followed: "AAPL is already on your watchlist." (no error state, nothing written)
  - 50 reached (the database trigger refuses): "Your watchlist is limited to 50 companies."
  - save failed: "Couldn't add AAPL. Try again." with the field value kept.
- On success the row appears at the bottom, the field clears and keeps focus, and the count and
  summary update. The new company is shown in the feed by default.
- Known limit, unchanged: the news backend only collects filings for tickers in its source
  config, so a company outside it follows fine but shows no stories.

### Show in feed switch

- Off saves `show_in_feed = false`; on saves `true`. The change is applied at once and rolled
  back with an inline message if the save fails ("Couldn't update AAPL. Try again.").
- A paused company stays on the watchlist page and counts toward "PAUSED".
- In `/feed`, a paused company is left out of the stories request and the ticker filter chips.
  The feed sidebar's "Your watchlist" still lists it, dimmed (muted text and marker, no active
  styling, `aria-label` or visually hidden text "paused"). The feed page's stories use only rows
  with `show_in_feed = true`; with none, it behaves as an empty watchlist.

### Remove

- Deletes the row and removes it from the list, counts and feed. No confirmation dialog and no
  undo (the design has neither); the removal is announced in a polite live region.
- Failure restores the row with "Couldn't remove AAPL. Try again."

### Feel and accessibility

- Controls ignore a second click while their own request is in flight; different rows work
  independently.
- Switch: `role="switch"` with `aria-checked`; Remove: a button with `aria-label="Remove AAPL"`.
- Errors are tied to the field with `aria-describedby`; messages are announced.
- Focus after Remove moves to the next row's Remove button, else the add field.

## Server

New actions in `src/app/actions/watchlist.ts`, each: `await` the session client, require a user
(else `{ ok: false, error: "unauthenticated" }`), validate, write through the session client so
RLS applies, `revalidatePath("/feed")` and `revalidatePath("/watchlist")`, return
`{ ok: true }` or `{ ok: false, error }` with a short code, never a raw database message.

| Action                | Input                             | Does                                                                                      |
| --------------------- | --------------------------------- | ----------------------------------------------------------------------------------------- |
| `addTickerAction`     | `ticker: string`                  | normalise, validate, insert; a conflict on `(user_id, ticker)` returns `already_followed` |
| `setShowInFeedAction` | `ticker: string`, `show: boolean` | update `show_in_feed` for that user's ticker                                              |
| `removeTickerAction`  | `ticker: string`                  | delete that user's ticker                                                                 |

Store functions (`src/lib/watchlist/store.ts`): `listWatchlist(userId)` returning
`{ ticker, showInFeed }[]` ordered by `created_at`, plus the three writes above. Map the cap
trigger's error to `too_many`.

`/feed` changes: its watchlist read filters on `show_in_feed = true`. `getFeed` itself stays as
it is.

## Edge cases

- Ticker typed in lower case, with spaces or commas: normalised, and a comma or inner space is
  invalid because this field takes one ticker.
- Same ticker added twice quickly: the second returns `already_followed`.
- Session expired: the action answers `unauthenticated` and the page sends the user to login.
- Adding when 50 are followed: refused with the limit message; the list is unchanged.
- Toggling or removing a ticker that another tab already removed: treated as success for remove
  and refreshed from the server for the switch.
- Everything paused: the feed shows its "no stories yet" state, not news for everyone.

## Testing

- **Unit (vitest):** `normalizeTicker` and `parseTickers` (case, whitespace, `BRK.B`, digits,
  empty); the store functions with the existing mocked Supabase client pattern; each action for
  unauthenticated, invalid, duplicate, cap, success; the feed's watchlist read leaving out
  paused tickers; the page's counts, suggestions list and every error message; the add field
  upper-casing typed and pasted text; rollback on a failed toggle or remove.
- **Playwright:** drive the real flow through the existing fake-actions approach used for
  onboarding and the settings page (live Supabase is not needed), plus the fake news server for
  `/feed`: add `aapl` and see `AAPL`; add an invalid and a duplicate ticker; pause a company and
  see it vanish from the feed; remove one; check desktop and mobile layouts and both themes.
- **Migration:** apply to a branch database and check that a user cannot update any column
  except `show_in_feed`, nor touch another user's row (RLS), and that the 50 cap still holds.

## Decisions on the former open questions

1. Paused companies stay in the feed sidebar's watchlist, dimmed.
2. Unknown tickers show the hint "Name unavailable".
3. The add field stays single-ticker.
