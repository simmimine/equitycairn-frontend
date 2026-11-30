// A stand-in for equitycairn-news-backend, for Playwright (see
// playwright.config.ts). Replies follow `StoryList` in its docs/openapi.json.
//
// Tickers with a meaning of their own: DOWN (anywhere in the list) answers 500,
// NONE has no stories, MORE says there are older ones, LONG has a story with
// very long unbroken text. As on the real service, a share class is `BRK-B`:
// `BRK.B` has no stories. As on the real service, no tickers means every
// company; the app must never ask that, so here it is a 500.
//
// One departure from the real service, for layout tests: a ticker starting
// OVERSIZE is accepted at any length. Every other ticker over 12 is a 400.
//
// A test can also break, hold back and mend a ticker of its own:
// POST /e2e/tickers/<TICKER>?down=0|1&hold=0|1
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

/** Set by playwright.config.ts, from e2e/helpers.ts. */
function setting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const PORT = Number(setting("E2E_NEWS_PORT"));
const KEY = setting("E2E_NEWS_KEY");
const GENERATED_AT = Date.parse("2026-11-25T12:00:00Z");
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
// Under the app's 8 second timeout, so a test that never lets go still ends.
// So whatever a test does while a reply is held must take less than this.
const MAX_HOLD = 6000;

const COMPANIES = {
  AAPL: "Apple Inc.",
  NVDA: "NVIDIA Corporation",
  MSFT: "Microsoft Corporation",
  "BRK-B": "Berkshire Hathaway Inc.",
};

const sample = (headline, publisher, count, age = 0) => ({
  headline,
  publisher,
  count,
  age,
});
const FILING = "Company filing";

/** The three stories on the design boards. */
const BOARD_SAMPLES = {
  AAPL: sample(
    "Example coverage: company updates its services lineup",
    "Example Publisher",
    3,
  ),
  NVDA: sample(
    "Example coverage: new platform draws data-center interest",
    "Example Wire",
    1,
  ),
  MSFT: sample(
    "Example filing: quarterly report adds context to company updates",
    FILING,
    1,
  ),
};

const LATEST = sample(
  "Example coverage: company shares a business update",
  "Example Publisher",
  2,
);

// One older story per ticker, taken in turn, so that each time range shows a
// different set.
const OLDER = [
  sample(
    "Example coverage: leadership outlines plans for the year",
    "Example Wire",
    2,
    3 * DAY,
  ),
  sample(
    "Example filing: current report notes a company event",
    FILING,
    1,
    14 * DAY,
  ),
  sample(
    "Example coverage: analysts revisit the product roadmap",
    "Example Publisher",
    1,
    45 * DAY,
  ),
];

/** Tickers a test has taken over: { down, hold, waiting }. */
const controlled = new Map();

function uuid(name) {
  const hex = createHash("sha256").update(name).digest("hex");
  return hex.replace(
    /^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/,
    "$1-$2-4$3-8$4-$5",
  );
}

function story(id, tickers, { headline, publisher, count }, age, url) {
  const published = new Date(GENERATED_AT - age).toISOString();
  const filing = publisher === FILING;
  return {
    id: uuid(id),
    headline,
    publisher,
    kind: filing ? "regulatory_filing" : "publisher_report",
    url,
    published_at: published,
    first_seen_at: published,
    updated_at: published,
    source: {
      key: publisher.toLowerCase().replaceAll(" ", "-").slice(0, 63),
      name: publisher,
      attribution: `Credit: ${publisher}`,
    },
    tickers: [...tickers]
      .sort()
      .map((ticker) => ({ ticker, company: COMPANIES[ticker] ?? "" })),
    coverage_count: count,
  };
}

function storiesFor(tickers) {
  const stories = tickers.flatMap((ticker, i) => {
    if (ticker === "NONE" || ticker === "LONG" || ticker.includes(".")) {
      return [];
    }
    // Spaced so that 50 latest stories all stay inside the past 24 hours.
    const offset = (18 + i * 25) * MINUTE;
    const older = OLDER[i % OLDER.length];
    const one = (slot, content, age) =>
      story(
        `${ticker}/${slot}`,
        [ticker],
        content,
        age,
        `https://example.com/${ticker}/${slot}`,
      );
    return [
      one("latest", BOARD_SAMPLES[ticker] ?? LATEST, offset),
      one("older", older, older.age + offset),
    ];
  });
  if (tickers.includes("LONG")) {
    const long = story(
      `LONG/${tickers.join()}`,
      tickers,
      sample("Headline".repeat(30), "Publisher".repeat(20), 2),
      5 * MINUTE,
      `https://example.com/${"long".repeat(50)}`,
    );
    long.source.attribution = "Attribution".repeat(30);
    stories.push(long);
  }
  // ISO strings in UTC sort as text.
  return stories.sort((a, b) => b.published_at.localeCompare(a.published_at));
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function fail(res, status, code, message) {
  send(res, status, { error: { code, message }, request_id: randomUUID() });
}

/** Resolves once none of `tickers` is held. */
async function released(tickers) {
  const waits = tickers
    .map((ticker) => controlled.get(ticker))
    .filter((state) => state?.hold)
    .map(
      (state) =>
        new Promise((resolve) => {
          state.waiting.push(resolve);
          setTimeout(resolve, MAX_HOLD).unref();
        }),
    );
  await Promise.all(waits);
}

function control(res, ticker, params) {
  const state = controlled.get(ticker) ?? { waiting: [] };
  state.down = params.get("down") === "1";
  state.hold = params.get("hold") === "1";
  controlled.set(ticker, state);
  if (!state.hold) state.waiting.splice(0).forEach((resolve) => resolve());
  send(res, 204);
}

async function listNews(req, res, params) {
  if (req.headers.authorization !== `Bearer ${KEY}`) {
    return fail(res, 401, "unauthorized", "missing or wrong API key");
  }
  const list = params.get("tickers");
  const tickers = list ? list.split(",") : [];
  if (tickers.length === 0) {
    return fail(res, 500, "internal", "asked for every company");
  }
  if (
    tickers.length > 50 ||
    !tickers.every((ticker) =>
      /^([A-Za-z0-9.-]{1,12}|OVERSIZE[A-Z]+)$/.test(ticker),
    )
  ) {
    return fail(res, 400, "invalid_parameter", "tickers");
  }
  const limit = Number(params.get("limit") ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return fail(res, 400, "invalid_parameter", "limit");
  }
  // Case is ignored.
  const wanted = [...new Set(tickers.map((ticker) => ticker.toUpperCase()))];
  await released(wanted);
  if (
    wanted.includes("DOWN") ||
    wanted.some((ticker) => controlled.get(ticker)?.down)
  ) {
    return fail(res, 500, "internal", "something went wrong");
  }
  const stories = storiesFor(wanted);
  const more = stories.length > limit || wanted.includes("MORE");
  send(res, 200, {
    data: stories.slice(0, limit),
    next_cursor: more ? "e2e-cursor" : null,
    generated_at: new Date(GENERATED_AT).toISOString(),
  });
}

createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const taken = url.pathname.match(/^\/e2e\/tickers\/([A-Z0-9]{1,12})$/);
  if (req.method === "POST" && taken) {
    return control(res, taken[1], url.searchParams);
  }
  if (req.method === "GET" && url.pathname === "/readyz") {
    return send(res, 200, { status: "ready" });
  }
  if (req.method === "GET" && url.pathname === "/v1/news") {
    return listNews(req, res, url.searchParams);
  }
  fail(res, 404, "not_found", "no such route");
}).listen(PORT, "127.0.0.1");
