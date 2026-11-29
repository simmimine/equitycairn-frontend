// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { listNews, NewsApiError } from "./client";

const KEY = "test-news-key-123";
const fetchMock = vi.fn<typeof fetch>();
const warn = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEWS_API_URL", "http://news.test:8080");
  vi.stubEnv("NEWS_API_KEY", KEY);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  warn.mockReset();
  vi.spyOn(console, "warn").mockImplementation(warn);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const apiStory = (overrides: Record<string, unknown> = {}) => ({
  id: "11111111-1111-1111-1111-111111111111",
  headline: "Apple files 10-Q",
  publisher: "SEC EDGAR",
  kind: "regulatory_filing",
  url: "https://www.sec.gov/filing/1",
  published_at: "2026-11-29T10:00:00Z",
  first_seen_at: "2026-11-29T10:01:00Z",
  updated_at: "2026-11-29T10:01:00Z",
  source: { key: "sec", name: "SEC EDGAR", attribution: "Source: SEC" },
  tickers: [{ ticker: "AAPL", company: "Apple Inc." }],
  coverage_count: 3,
  ...overrides,
});

const envelope = (overrides: Record<string, unknown> = {}) => ({
  data: [apiStory()],
  next_cursor: null,
  generated_at: "2026-11-29T11:00:00Z",
  ...overrides,
});

function reply(body: unknown, status = 200) {
  fetchMock.mockResolvedValue(
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    }),
  );
}

async function failure(): Promise<Error> {
  const error = await listNews(["AAPL"]).then(
    () => {
      throw new Error("expected listNews to reject");
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(NewsApiError);
  const { message, cause } = error as Error;
  expect(message).not.toContain(KEY);
  expect(cause).toBeUndefined();
  return error as Error;
}

describe("listNews request", () => {
  it("sends the exact URL, headers and fetch options", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    reply(envelope());

    await listNews(["AAPL", "BRK-B"]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "http://news.test:8080/v1/news?tickers=AAPL,BRK-B&limit=100",
    );
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.headers).toEqual({
      Authorization: `Bearer ${KEY}`,
      Accept: "application/json",
    });
    expect(init?.cache).toBe("no-store");
    expect(init?.redirect).toBe("error");
    expect(timeout).toHaveBeenCalledWith(8000);
    expect(init?.signal).toBe(timeout.mock.results[0].value);
  });

  it.each([
    ["http://news.test/", "http://news.test/v1/news"],
    ["https://news.test/api", "https://news.test/api/v1/news"],
    ["https://news.test/api/", "https://news.test/api/v1/news"],
  ])("accepts the base URL %s", async (base, expected) => {
    vi.stubEnv("NEWS_API_URL", base);
    reply(envelope());

    await listNews(["AAPL"]);

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${expected}?tickers=AAPL&limit=100`,
    );
  });
});

describe("listNews reply", () => {
  it("maps a story", async () => {
    reply(envelope());

    await expect(listNews(["AAPL"])).resolves.toEqual({
      stories: [
        {
          id: "11111111-1111-1111-1111-111111111111",
          headline: "Apple files 10-Q",
          publisher: "SEC EDGAR",
          kind: "regulatory_filing",
          url: "https://www.sec.gov/filing/1",
          publishedAt: "2026-11-29T10:00:00.000Z",
          attribution: "Source: SEC",
          tickers: [{ ticker: "AAPL", company: "Apple Inc." }],
          coverageCount: 3,
        },
      ],
      hasMore: false,
      generatedAt: "2026-11-29T11:00:00.000Z",
    });
  });

  it("has more only when the cursor is not null", async () => {
    reply(envelope({ next_cursor: "abc" }));

    await expect(listNews(["AAPL"])).resolves.toMatchObject({ hasMore: true });
  });

  it("accepts Go times with nanoseconds and offsets", async () => {
    reply(
      envelope({
        data: [apiStory({ published_at: "2026-11-29T10:00:00.123456789Z" })],
        generated_at: "2026-11-29T12:00:00.987654321+01:00",
      }),
    );

    const page = await listNews(["AAPL"]);

    expect(page.stories[0].publishedAt).toBe("2026-11-29T10:00:00.123Z");
    expect(page.generatedAt).toBe("2026-11-29T11:00:00.987Z");
  });

  it("counts a missing coverage_count as 1 and keeps an empty company", async () => {
    reply(
      envelope({
        data: [
          apiStory({
            coverage_count: undefined,
            tickers: [{ ticker: "AAPL", company: "" }],
          }),
        ],
      }),
    );

    const [story] = (await listNews(["AAPL"])).stories;

    expect(story.coverageCount).toBe(1);
    expect(story.tickers).toEqual([{ ticker: "AAPL", company: "" }]);
  });

  it.each<[string, unknown]>([
    ["not an object", null],
    ["no headline", apiStory({ id: "bad", headline: undefined })],
    ["an unknown kind", apiStory({ id: "bad", kind: "rumour" })],
    ["a bad time", apiStory({ id: "bad", published_at: "yesterday" })],
    [
      "no attribution",
      apiStory({ id: "bad", source: { key: "sec", name: "SEC" } }),
    ],
    ["a script link", apiStory({ id: "bad", url: "javascript:alert(1)" })],
    ["bad tickers", apiStory({ id: "bad", tickers: null })],
  ])("skips a story with %s and keeps the rest", async (_name, bad) => {
    reply(
      envelope({
        data: [apiStory({ id: "a" }), bad, apiStory({ id: "c" })],
      }),
    );

    const { stories } = await listNews(["AAPL"]);

    expect(stories.map((s) => s.id)).toEqual(["a", "c"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("warns once with only the count of skipped stories", async () => {
    reply(
      envelope({
        data: [
          apiStory({ id: "a" }),
          apiStory({ id: "a" }),
          apiStory({ id: "bad", headline: KEY, kind: "rumour" }),
          null,
        ],
      }),
    );

    await listNews(["AAPL"]);

    expect(warn.mock.calls).toEqual([["news API: skipped 2 invalid stories"]]);
  });

  it("words the warning for a single skipped story", async () => {
    reply(envelope({ data: [apiStory(), null] }));

    await listNews(["AAPL"]);

    expect(warn.mock.calls).toEqual([["news API: skipped 1 invalid story"]]);
  });

  it("does not warn about duplicates", async () => {
    reply(envelope({ data: [apiStory(), apiStory()] }));

    await listNews(["AAPL"]);

    expect(warn).not.toHaveBeenCalled();
  });

  it("returns no stories for an empty list", async () => {
    reply(envelope({ data: [] }));

    await expect(listNews(["AAPL"])).resolves.toMatchObject({ stories: [] });
    expect(warn).not.toHaveBeenCalled();
  });

  it("drops duplicate ids, keeping the first and the order", async () => {
    reply(
      envelope({
        data: [
          apiStory({ id: "b", headline: "first" }),
          apiStory({ id: "a" }),
          apiStory({ id: "b", headline: "second" }),
        ],
      }),
    );

    const { stories } = await listNews(["AAPL"]);

    expect(stories.map((s) => s.id)).toEqual(["b", "a"]);
    expect(stories[0].headline).toBe("first");
  });
});

describe("listNews failures", () => {
  it.each(["NEWS_API_URL", "NEWS_API_KEY"])(
    "throws without %s and makes no request",
    async (name) => {
      vi.stubEnv(name, "");

      expect((await failure()).message).toContain(name);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(["not a url", "localhost:8080", "ftp://news.test"])(
    "throws for the unusable NEWS_API_URL %s and makes no request",
    async (base) => {
      vi.stubEnv("NEWS_API_URL", base);

      expect((await failure()).message).toContain("NEWS_API_URL");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([401, 429, 500])(
    "names HTTP %i and the request id",
    async (status) => {
      reply(
        { error: { code: "internal", message: "x" }, request_id: "req-42" },
        status,
      );

      const { message } = await failure();

      expect(message).toContain(String(status));
      expect(message).toContain("req-42");
    },
  );

  it("names the status when the error reply is not JSON", async () => {
    reply("<html>Bad gateway</html>", 502);

    expect((await failure()).message).toContain("502");
  });

  it("does not repeat a request id that holds the key", async () => {
    reply({ request_id: KEY }, 401);

    expect((await failure()).message).toContain("401");
  });

  it.each([
    ["a network error", new TypeError(`fetch failed for Bearer ${KEY}`)],
    ["a timeout", new DOMException("timed out", "TimeoutError")],
  ])("names %s without repeating its message", async (_name, thrown) => {
    fetchMock.mockRejectedValue(thrown);

    expect((await failure()).message).toContain(thrown.name);
  });

  it("names a timeout while the body is being read", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    } as Response);

    expect((await failure()).message).toContain("TimeoutError");
  });

  // Next ends a prerender by rejecting fetch; that is not a news API failure.
  it.each(["request", "body"])(
    "passes on Next's prerender interrupt from the %s",
    async (stage) => {
      const interrupt = Object.assign(new Error("prerender is complete"), {
        digest: "HANGING_PROMISE_REJECTION",
      });
      if (stage === "request") fetchMock.mockRejectedValue(interrupt);
      else {
        fetchMock.mockResolvedValue({
          ok: true,
          status: 200,
          json: () => Promise.reject(interrupt),
        } as Response);
      }

      await expect(listNews(["AAPL"])).rejects.toBe(interrupt);
    },
  );

  it("throws for a body that is not JSON", async () => {
    reply(`not json ${KEY}`);

    expect((await failure()).message).toContain("SyntaxError");
  });

  it.each<[string, unknown]>([
    ["is not an object", []],
    ["has no data array", envelope({ data: null })],
    ["has no next_cursor", envelope({ next_cursor: undefined })],
    ["has a numeric next_cursor", envelope({ next_cursor: 2 })],
    ["has a bad generated_at", envelope({ generated_at: "now" })],
  ])("throws when the envelope %s", async (_name, body) => {
    reply(body);

    await failure();
  });

  it("throws when every story is invalid", async () => {
    reply(envelope({ data: [null, apiStory({ kind: "rumour" })] }));

    expect((await failure()).message).toContain("no valid stories");
    expect(warn.mock.calls).toEqual([["news API: skipped 2 invalid stories"]]);
  });
});
