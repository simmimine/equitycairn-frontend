import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const addTicker = vi.fn();
const setShowInFeed = vi.fn();
const removeTicker = vi.fn();
const revalidatePath = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (...a: unknown[]) => revalidatePath(...a),
}));
vi.mock("@/lib/auth/session", () => ({ getUser: () => getUser() }));
vi.mock("@/lib/watchlist/store", () => ({
  addTicker: (...a: unknown[]) => addTicker(...a),
  setShowInFeed: (...a: unknown[]) => setShowInFeed(...a),
  removeTicker: (...a: unknown[]) => removeTicker(...a),
}));

import {
  addTickerAction,
  removeTickerAction,
  setShowInFeedAction,
} from "./watchlist";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ id: "u1" });
  addTicker.mockResolvedValue("ok");
});

afterEach(() => vi.restoreAllMocks());

function expectRefreshed() {
  expect(revalidatePath).toHaveBeenCalledWith("/feed");
  expect(revalidatePath).toHaveBeenCalledWith("/watchlist");
}

describe("addTickerAction", () => {
  it("stores a lower-case, padded ticker upper-case", async () => {
    expect(await addTickerAction("  aapl ")).toEqual({ ok: true });
    expect(addTicker).toHaveBeenCalledWith("u1", "AAPL");
    expectRefreshed();
  });

  it("needs a session", async () => {
    getUser.mockResolvedValue(null);
    expect(await addTickerAction("AAPL")).toEqual({
      ok: false,
      error: "unauthenticated",
    });
    expect(addTicker).not.toHaveBeenCalled();
  });

  it.each(["", "   ", "aapl msft", "AAPL,MSFT", "AAPL1", 42 as never])(
    "rejects %j as invalid",
    async (input) => {
      expect(await addTickerAction(input)).toEqual({
        ok: false,
        error: "invalid",
      });
      expect(addTicker).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("reports a duplicate", async () => {
    addTicker.mockResolvedValue("already_followed");
    expect(await addTickerAction("AAPL")).toEqual({
      ok: false,
      error: "already_followed",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports the cap", async () => {
    addTicker.mockResolvedValue("too_many");
    expect(await addTickerAction("AAPL")).toEqual({
      ok: false,
      error: "too_many",
    });
  });

  it("hides a store failure behind server_error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    addTicker.mockRejectedValue(new Error("db down"));
    expect(await addTickerAction("AAPL")).toEqual({
      ok: false,
      error: "server_error",
    });
  });
});

describe("setShowInFeedAction", () => {
  it("updates the normalised ticker and refreshes", async () => {
    expect(await setShowInFeedAction("aapl", false)).toEqual({ ok: true });
    expect(setShowInFeed).toHaveBeenCalledWith("u1", "AAPL", false);
    expectRefreshed();
  });

  it("reports not_found when the row is already gone", async () => {
    setShowInFeed.mockResolvedValue("not_found");
    expect(await setShowInFeedAction("AAPL", false)).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("needs a session", async () => {
    getUser.mockResolvedValue(null);
    expect(await setShowInFeedAction("AAPL", true)).toEqual({
      ok: false,
      error: "unauthenticated",
    });
    expect(setShowInFeed).not.toHaveBeenCalled();
  });

  it.each(["", "aapl msft", "AAPL1"])("rejects %j", async (input) => {
    expect(await setShowInFeedAction(input, true)).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(setShowInFeed).not.toHaveBeenCalled();
  });

  it("rejects a non-boolean switch value", async () => {
    expect(await setShowInFeedAction("AAPL", "yes" as never)).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("hides a store failure behind server_error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    setShowInFeed.mockRejectedValue(new Error("db down"));
    expect(await setShowInFeedAction("AAPL", true)).toEqual({
      ok: false,
      error: "server_error",
    });
  });
});

describe("removeTickerAction", () => {
  it("removes the normalised ticker and refreshes", async () => {
    expect(await removeTickerAction("aapl")).toEqual({ ok: true });
    expect(removeTicker).toHaveBeenCalledWith("u1", "AAPL");
    expectRefreshed();
  });

  it("needs a session", async () => {
    getUser.mockResolvedValue(null);
    expect(await removeTickerAction("AAPL")).toEqual({
      ok: false,
      error: "unauthenticated",
    });
    expect(removeTicker).not.toHaveBeenCalled();
  });

  it.each(["", "aapl msft", "AAPL1"])("rejects %j", async (input) => {
    expect(await removeTickerAction(input)).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(removeTicker).not.toHaveBeenCalled();
  });

  it("hides a store failure behind server_error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    removeTicker.mockRejectedValue(new Error("db down"));
    expect(await removeTickerAction("AAPL")).toEqual({
      ok: false,
      error: "server_error",
    });
  });
});
