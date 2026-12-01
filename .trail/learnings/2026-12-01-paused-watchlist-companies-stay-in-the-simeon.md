---
title: "Paused watchlist companies stay in the feed sidebar, dimmed, and the add field takes one ticker"
author: Simeon
date: 2026-12-01
branch: feature/watchlist-page
id: l-8939730c
scope: repo
status: active
src: agent
touches:
  - docs/superpowers/specs/2026-12-01-watchlist-page-design.md
  - src/lib/onboarding/schema.ts
---

## Decided
The owner chose to keep a paused (not shown in feed) company listed in the feed sidebar, dimmed, rather than hiding it, so the sidebar still matches the watchlist while stories and filter chips use only shown companies. An unknown ticker shows the hint "Name unavailable". The add field takes a single ticker, unlike onboarding's list, and uppercases as typed.

## Tried and ruled out
CSS uppercase alone for the add field: the submitted value would stay lower case, so the value itself is uppercased and the server normalises again.

## Watch out
The news API reads "no tickers" as every company, so an empty or fully paused watchlist must never make a news request.

In the code: docs/superpowers/specs/2026-12-01-watchlist-page-design.md; the shared normaliser lives in src/lib/onboarding/schema.ts.
In a new worktree `pnpm typecheck` fails with "Cannot find name 'LayoutProps'" because Next's generated route types do not exist yet. It is not caused by your change.

In the code: run `pnpm exec next typegen`, then `pnpm typecheck`.
