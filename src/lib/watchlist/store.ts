import "server-only";

import { createSessionClient } from "@/lib/auth/session";

export type WatchlistEntry = { ticker: string; showInFeed: boolean };
export type AddTickerResult = "ok" | "already_followed" | "too_many";

type DbError = { message: string; code?: string } | null;

// The message stays inside the server log; callers only see a context string.
function check(context: string, error: DbError) {
  if (error) throw new Error(`watchlist store: ${context}: ${error.message}`);
}

// All access goes through the user's own session, so RLS limits it to their rows.

export async function listWatchlist(userId: string): Promise<WatchlistEntry[]> {
  const db = await createSessionClient();
  const { data, error } = await db
    .from("watchlist_items")
    .select("ticker,show_in_feed")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  check("list watchlist", error);
  return ((data ?? []) as { ticker: string; show_in_feed: boolean }[]).map(
    (r) => ({ ticker: r.ticker, showInFeed: r.show_in_feed }),
  );
}

export async function addTicker(
  userId: string,
  ticker: string,
): Promise<AddTickerResult> {
  const db = await createSessionClient();
  const { error } = await db
    .from("watchlist_items")
    .insert({ user_id: userId, ticker });
  if (error) {
    if (error.code === "23505") return "already_followed";
    if (error.message.includes("limited to 50")) return "too_many";
  }
  check("add ticker", error);
  return "ok";
}

export async function setShowInFeed(
  userId: string,
  ticker: string,
  show: boolean,
) {
  const db = await createSessionClient();
  const { error } = await db
    .from("watchlist_items")
    .update({ show_in_feed: show })
    .eq("user_id", userId)
    .eq("ticker", ticker);
  check("set show in feed", error);
}

export async function removeTicker(userId: string, ticker: string) {
  const db = await createSessionClient();
  const { error } = await db
    .from("watchlist_items")
    .delete()
    .eq("user_id", userId)
    .eq("ticker", ticker);
  check("remove ticker", error);
}
