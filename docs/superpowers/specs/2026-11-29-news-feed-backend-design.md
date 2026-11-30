# Feed page on the news backend

## Intent

Replace the mocked stories on `/feed` with real ones from `equitycairn-news-backend`
(contract: that repo's `docs/openapi.json`).

## Goals

- `/feed` shows the newest 100 stories for the user's watchlist, fetched on the server with
  `GET /v1/news` and `Authorization: Bearer <NEWS_API_KEY>`.
- The existing ticker, time, source and search filters keep working in the browser.
- Unit tests and Playwright tests cover it; Playwright runs the real fetching code against a
  fake news server.

## Non-goals

- Looking up older stories, paging, backend search: a later search page (owner's choice).
- Coverage view, saved stories, watchlist editing (still "coming soon").
- Changes to the backend repository.

## Anti-goals

- The API key reaching the browser or a log.
- A backend fault breaking the page.
- An empty watchlist showing every company's news.

## Approaches

1. **Newest 100 on the server, filtered in the browser (picked).** Keeps today's UI and instant
   filters; older stories are out of reach until the search page.
2. The same plus "Load more". Reaches further, but filters would only cover what is loaded.
3. Backend search and filters. Covers everything kept, but reworks the filter UI.

## Decided

- Settings: `NEWS_API_URL` and `NEWS_API_KEY`, server only, from the env file.
- The app writes `BRK.B`, the SEC source `BRK-B`: translate both ways.
- Real stories: no SAMPLE badge or "example content" notes; each card shows its source's
  required credit.
- States: "couldn't load" (with retry), "no stories yet", and a note when only the newest 100
  are shown.
- A story naming several followed companies shows each and matches each ticker filter.

## Known limit

The backend only collects SEC filings, for the tickers in its source config. Other watchlist
companies show nothing until added there.
