---
title: "Reusing a running app server in browser tests is now opt-in, and feed stories come from a fake news server"
author: Simeon
date: 2026-11-30
branch: feature/news-feed-backend
cost: { minutes: 44, tokens: 229343 }
id: l-f4636cc3
scope: repo
status: active
src: agent
touches:
  - README.md
  - e2e/fake-news-api.mjs
  - e2e/feed-breakpoints.spec.ts
  - e2e/feed.spec.ts
  - e2e/helpers.ts
  - playwright.config.ts
  - ".env.example"
  - src/app/e2e-feed/page.tsx
  - src/components/feed/feed-app.test.tsx
  - src/components/feed/feed-app.tsx
---

## Decided
Playwright reuses a running app server only with `E2E_REUSE_SERVER=1`, because that server may point at a real news backend. It must have the fake news URL and key as well as the `E2E_FAKE_*` variables, because it keeps its own settings. Playwright always starts the fake news server itself. This replaces the server reuse advice in the earlier learnings about beta-only accounts and about password change and account deletion.
Feed stories are no longer mocked: the test page loads them as the real page does, so tests cover the real request and reply handling.
A test that needs a failure or a slow reply holds or downs a ticker of its own through a control route, because that is safe under parallel tests and does not depend on how often Next renders.

## Tried and ruled out
- A fake that fails once, then succeeds: dropped because its outcome depends on how many times Next renders.

## Watch out
- A held reply is released after a limit under the app's request timeout, so work done while holding must be quicker.

In the code: playwright.config.ts, e2e/helpers.ts (`NEWS_API_URL`, `NEWS_API_KEY`), e2e/fake-news-api.mjs (`/e2e/tickers/<TICKER>?down=0|1&hold=0|1`), src/lib/feed/get-feed.ts. Command: `E2E_REUSE_SERVER=1 pnpm test:e2e`.
