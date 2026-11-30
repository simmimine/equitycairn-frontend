---
title: "The news client rethrows Next's own interrupts before wrapping a fetch error, or prerenders log false failures"
author: Simeon
date: 2026-11-30
branch: feature/news-feed-backend
cost: { minutes: 18, tokens: 189217 }
id: l-094674a2
scope: repo
status: active
src: agent
touches:
  - src/lib/news/client.ts
  - src/lib/news/client.test.ts
---

## Decided
`listNews` calls `unstable_rethrow(error)` before wrapping a fetch or body-read error, because with cached components on, Next ends a prerender by rejecting `fetch()` with digest `HANGING_PROMISE_REJECTION`. Wrapping it turned that into a logged "news API: request failed: Error" on every load of /e2e-feed.

The 2026-11-25 learning "The first feed page is UI on mocked stories" says feed stories are mocked and that filtering is client-side only for that reason. Neither holds any more: `getFeed` loads real stories through `listNews`, and filtering stays in the browser by choice.

In the code: `failed` in src/lib/news/client.ts, `getFeed` in src/lib/feed/get-feed.ts.

## Tried and ruled out
Relying on unit tests and `pnpm build`: both passed while the bug was there. It showed only in the server log of a `pnpm start` run against a fake news server, as an extra failure that never reached the server.

## Watch out
The log line holds only the error's name ("Error"), so it looks like a network fault. Check the digest before blaming the news service.
