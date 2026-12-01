"use client";

import { useEffect, useMemo } from "react";

import type { WatchlistResult } from "@/app/actions/watchlist";
import {
  WatchlistApp,
  type WatchlistActions,
} from "@/components/watchlist/watchlist-app";

function record(action: string, args: unknown[]) {
  (window.__authCalls ??= []).push({ action, args });
}

const DEFAULT_TICKERS = "AAPL,NVDA,ZZZZ:paused";

function parse(tickers: string | null) {
  return (tickers ?? DEFAULT_TICKERS)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [ticker, flag] = part.split(":");
      return { ticker, showInFeed: flag !== "paused" };
    });
}

/** The real page with fake actions, so specs need no Supabase session. */
export function WatchlistHarness({
  tickers,
  fail,
}: {
  tickers: string | null;
  fail: string;
}) {
  // Specs wait for this before interacting, so no click lands before hydration.
  useEffect(() => {
    document.body.dataset.hydrated = "true";
  }, []);

  const initial = useMemo(() => parse(tickers), [tickers]);
  const actions = useMemo<WatchlistActions>(() => {
    const failing = new Set(fail.split(",").map((f) => f.trim()));
    const answer = (name: string): WatchlistResult =>
      failing.has(name) ? { ok: false, error: "server_error" } : { ok: true };
    return {
      addTicker: async (ticker) => {
        record("addTicker", [ticker]);
        if (ticker === "LIMIT") return { ok: false, error: "too_many" };
        return answer("add");
      },
      setShowInFeed: async (ticker, show) => {
        record("setShowInFeed", [ticker, show]);
        return answer("toggle");
      },
      removeTicker: async (ticker) => {
        record("removeTicker", [ticker]);
        return answer("remove");
      },
    };
  }, [fail]);

  return (
    <WatchlistApp
      initial={initial}
      firstName="Simeon"
      signOutAction={async () => record("signOut", [])}
      actions={actions}
    />
  );
}
