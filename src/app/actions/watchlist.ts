"use server";

import { revalidatePath } from "next/cache";

import { getUser } from "@/lib/auth/session";
import { isValidTicker, normalizeTicker } from "@/lib/onboarding/schema";
import { addTicker, removeTicker, setShowInFeed } from "@/lib/watchlist/store";

export type WatchlistResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | "unauthenticated"
        | "invalid"
        | "already_followed"
        | "too_many"
        | "not_found"
        | "server_error";
    };

function refresh() {
  revalidatePath("/feed");
  revalidatePath("/watchlist");
}

function fail(action: string, err: unknown): WatchlistResult {
  console.error(
    `${action} failure`,
    err instanceof Error ? err.message : "unknown",
  );
  return { ok: false, error: "server_error" };
}

export async function addTickerAction(
  ticker: string,
): Promise<WatchlistResult> {
  try {
    const user = await getUser();
    if (!user) return { ok: false, error: "unauthenticated" };
    const clean = normalizeTicker(ticker);
    if (!isValidTicker(clean)) return { ok: false, error: "invalid" };
    const result = await addTicker(user.id, clean);
    if (result !== "ok") return { ok: false, error: result };
    refresh();
    return { ok: true };
  } catch (err) {
    return fail("addTicker", err);
  }
}

export async function setShowInFeedAction(
  ticker: string,
  show: boolean,
): Promise<WatchlistResult> {
  try {
    const user = await getUser();
    if (!user) return { ok: false, error: "unauthenticated" };
    const clean = normalizeTicker(ticker);
    if (!isValidTicker(clean) || typeof show !== "boolean") {
      return { ok: false, error: "invalid" };
    }
    const result = await setShowInFeed(user.id, clean, show);
    if (result === "not_found") {
      refresh();
      return { ok: false, error: "not_found" };
    }
    refresh();
    return { ok: true };
  } catch (err) {
    return fail("setShowInFeed", err);
  }
}

export async function removeTickerAction(
  ticker: string,
): Promise<WatchlistResult> {
  try {
    const user = await getUser();
    if (!user) return { ok: false, error: "unauthenticated" };
    const clean = normalizeTicker(ticker);
    if (!isValidTicker(clean)) return { ok: false, error: "invalid" };
    await removeTicker(user.id, clean);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail("removeTicker", err);
  }
}
