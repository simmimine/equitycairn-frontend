---
title: The feed loads only the newest news for a watchlist and filters it in the browser; older stories wait for a search page
author: Simeon
date: 2026-11-29
branch: feature/news-feed-backend
cost: { minutes: 2, tokens: 69540 }
id: l-ce83058d
scope: repo
status: active
src: agent
touches:
  - docs/superpowers/plans/2026-11-29-news-feed-backend.md
  - docs/superpowers/specs/2026-11-29-news-feed-backend-design.md
---

## Decided
The owner chose to load the newest 100 stories on the server and keep filtering in the browser. Looking up older stories belongs to a search page, to be built later.
The news key is server only, because the backend sends no CORS headers and the key must stay secret.
An empty watchlist must make no request: the backend treats a missing ticker list as every company.
The app writes share classes with a dot, the SEC source with a hyphen, so the frontend has to translate both ways.

In the code: docs/superpowers/specs/2026-11-29-news-feed-backend-design.md, NEWS_API_URL and NEWS_API_KEY; the contract is docs/openapi.json in equitycairn-news-backend.

## Tried and ruled out
A "Load more" button: filters would only cover what had been loaded.
Backend search and filtering on the feed: it means reworking the filter controls, with a round trip per change.

## Watch out
The backend only collects SEC filings, and only for the tickers listed in its source config. A watchlist outside that list shows nothing, which is not a frontend fault.
