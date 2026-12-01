import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; method: string; args: unknown[] };
let calls: Call[] = [];
let results: Record<string, { data: unknown; error: unknown }> = {};

function chain(table: string) {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "then") {
          return (resolve: (v: unknown) => void) =>
            resolve(results[table] ?? { data: null, error: null });
        }
        return (...args: unknown[]) => {
          calls.push({ table, method: prop, args });
          return proxy;
        };
      },
    },
  );
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  createSessionClient: async () => ({ from: (t: string) => chain(t) }),
}));

import { addTicker, listWatchlist, removeTicker, setShowInFeed } from "./store";

const UID = "user-1";

beforeEach(() => {
  calls = [];
  results = {};
});

describe("listWatchlist", () => {
  it("maps rows ordered by created_at ascending", async () => {
    results.watchlist_items = {
      data: [
        { ticker: "AAPL", show_in_feed: true },
        { ticker: "MSFT", show_in_feed: false },
      ],
      error: null,
    };
    expect(await listWatchlist(UID)).toEqual([
      { ticker: "AAPL", showInFeed: true },
      { ticker: "MSFT", showInFeed: false },
    ]);
    expect(calls).toContainEqual({
      table: "watchlist_items",
      method: "order",
      args: ["created_at", { ascending: true }],
    });
    expect(calls).toContainEqual({
      table: "watchlist_items",
      method: "order",
      args: ["ticker", { ascending: true }],
    });
    expect(calls).toContainEqual({
      table: "watchlist_items",
      method: "eq",
      args: ["user_id", UID],
    });
  });

  it("returns an empty list when there are no rows", async () => {
    results.watchlist_items = { data: null, error: null };
    expect(await listWatchlist(UID)).toEqual([]);
  });

  it("throws a generic error without the raw message", async () => {
    results.watchlist_items = { data: null, error: { message: "secret db" } };
    await expect(listWatchlist(UID)).rejects.toThrow(/list watchlist/);
  });
});

describe("addTicker", () => {
  it("inserts the row for the user", async () => {
    expect(await addTicker(UID, "AAPL")).toBe("ok");
    expect(calls).toContainEqual({
      table: "watchlist_items",
      method: "insert",
      args: [{ user_id: UID, ticker: "AAPL" }],
    });
  });

  it("maps a unique violation to already_followed", async () => {
    results.watchlist_items = {
      data: null,
      error: { code: "23505", message: "duplicate key" },
    };
    expect(await addTicker(UID, "AAPL")).toBe("already_followed");
  });

  it("maps the cap trigger to too_many", async () => {
    results.watchlist_items = {
      data: null,
      error: { message: "watchlist is limited to 50 companies" },
    };
    expect(await addTicker(UID, "AAPL")).toBe("too_many");
  });

  it("throws on any other error", async () => {
    results.watchlist_items = { data: null, error: { message: "boom" } };
    await expect(addTicker(UID, "AAPL")).rejects.toThrow(/add ticker/);
  });
});

describe("setShowInFeed", () => {
  it("updates only show_in_feed for that user's ticker", async () => {
    results.watchlist_items = { data: [{ ticker: "AAPL" }], error: null };
    expect(await setShowInFeed(UID, "AAPL", false)).toBe("ok");
    expect(calls).toEqual([
      {
        table: "watchlist_items",
        method: "update",
        args: [{ show_in_feed: false }],
      },
      { table: "watchlist_items", method: "eq", args: ["user_id", UID] },
      { table: "watchlist_items", method: "eq", args: ["ticker", "AAPL"] },
      { table: "watchlist_items", method: "select", args: ["ticker"] },
    ]);
  });

  it("reports not_found when no row was updated", async () => {
    results.watchlist_items = { data: [], error: null };
    expect(await setShowInFeed(UID, "AAPL", false)).toBe("not_found");
    results.watchlist_items = { data: null, error: null };
    expect(await setShowInFeed(UID, "AAPL", false)).toBe("not_found");
  });

  it("throws on error", async () => {
    results.watchlist_items = { data: null, error: { message: "boom" } };
    await expect(setShowInFeed(UID, "AAPL", true)).rejects.toThrow(
      /set show in feed/,
    );
  });
});

describe("removeTicker", () => {
  it("deletes that user's ticker", async () => {
    await removeTicker(UID, "AAPL");
    expect(calls).toEqual([
      { table: "watchlist_items", method: "delete", args: [] },
      { table: "watchlist_items", method: "eq", args: ["user_id", UID] },
      { table: "watchlist_items", method: "eq", args: ["ticker", "AAPL"] },
    ]);
  });

  it("throws on error", async () => {
    results.watchlist_items = { data: null, error: { message: "boom" } };
    await expect(removeTicker(UID, "AAPL")).rejects.toThrow(/remove ticker/);
  });
});
