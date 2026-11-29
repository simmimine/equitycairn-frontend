---
title: The feed loads only the newest news for a watchlist and filters it in the browser; older stories wait for a search page
author: Simeon
date: 2026-11-29
branch: feature/news-feed-backend
cost: { minutes: 9, tokens: 87849 }
id: l-ce83058d
scope: repo
status: active
src: agent
touches:
  - docs/superpowers/plans/2026-11-29-news-feed-backend.md
  - docs/superpowers/specs/2026-11-29-news-feed-backend-design.md
  - src/lib/news/client.test.ts
  - src/lib/news/client.ts
---

## Decided
The owner chose to load the newest 100 stories on the server and keep filtering in the browser. Looking up older stories belongs to a search page, to be built later.
The news key is server only, because the backend sends no CORS headers and the key must stay secret.
An empty watchlist must make no request: the backend treats a missing ticker list as every company.
The app writes share classes with a dot, the SEC source with a hyphen, so the frontend has to translate both ways.

In the code: docs/superpowers/specs/2026-11-29-news-feed-backend-design.md, NEWS_API_URL and NEWS_API_KEY; the contract is docs/openapi.json in equitycairn-news-backend.
`listNews` calls `unstable_rethrow(error)` before wrapping a fetch or body-read error. With cached components on, Next ends a prerender by rejecting `fetch()` with digest `HANGING_PROMISE_REJECTION`; wrapping it turned that into a logged "news API: request failed: Error" on every load of /e2e-feed.

## Tried and ruled out
A "Load more" button: filters would only cover what had been loaded.
Backend search and filtering on the feed: it means reworking the filter controls, with a round trip per change.
Relying on unit tests and `pnpm build`: both passed while the bug was there. It showed only in the server log of a `pnpm start` run against a fake news server, as an extra failure that never reached the server.

## Watch out
The backend only collects SEC filings, and only for the tickers listed in its source config. A watchlist outside that list shows nothing, which is not a frontend fault.
The log line holds only the error's name ("Error"), so it looks like a network fault. Check the digest before blaming the news service.

In the code: `failed` in src/lib/news/client.ts.
