"use client";

import { cn } from "cn";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type { WatchlistResult } from "@/app/actions/watchlist";
import { SURFACE, TEXT_LINK } from "@/components/brand/styles";
import { AppHeader } from "@/components/feed/app-header";
import { ComingSoonProvider } from "@/components/feed/coming-soon";
import { Sidebar } from "@/components/feed/sidebar";
import { FOCUS_RING } from "@/components/feed/styles";
import { TabBar } from "@/components/feed/tab-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { companyName } from "@/lib/feed/format";
import { POPULAR_COMPANIES } from "@/lib/onboarding/companies";
import { isValidTicker, normalizeTicker } from "@/lib/onboarding/schema";

import { WatchlistRow, type RowItem } from "./watchlist-row";

export type WatchlistActions = {
  addTicker: (ticker: string) => Promise<WatchlistResult>;
  setShowInFeed: (ticker: string, show: boolean) => Promise<WatchlistResult>;
  removeTicker: (ticker: string) => Promise<WatchlistResult>;
};

const MAX_SUGGESTIONS = 4;
const EMPTY_MESSAGE = "Enter a ticker, for example AAPL.";
const INVALID_MESSAGE = "Tickers are 1–6 letters, like AAPL or BRK.B.";
const LIMIT_MESSAGE = "Your watchlist is limited to 50 companies.";

type FieldMessage = { text: string; invalid: boolean };
type Focus = { row: string } | "field" | "chip";

const LABEL = "text-[0.6875rem] font-bold tracking-wide text-muted-foreground";

export function WatchlistApp({
  initial,
  firstName,
  signOutAction,
  actions,
}: {
  initial: RowItem[];
  firstName: string | null;
  signOutAction: () => void | Promise<void>;
  actions: WatchlistActions;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<FieldMessage | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState("");
  const [adding, setAdding] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const suggestions = useRef<HTMLDivElement>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const busy = useRef(new Set<string>());
  const addingNow = useRef(false);
  const focusAfter = useRef<Focus | null>(null);
  const messageId = useId();

  // Focus is moved once the list that no longer has the old target is drawn.
  useLayoutEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    if (target === "chip") {
      const chip = suggestions.current?.querySelector("button");
      (chip ?? input.current)?.focus();
    } else if (target === "field") {
      input.current?.focus();
    } else {
      (removeButtons.current.get(target.row) ?? input.current)?.focus();
    }
  }, [items]);

  const paused = items.filter((item) => !item.showInFeed).length;
  // The header search narrows the rows only; counts use the full list.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      ({ ticker }) =>
        ticker.toLowerCase().includes(q) ||
        (companyName(ticker) ?? "").toLowerCase().includes(q),
    );
  }, [items, query]);
  const followed = useMemo(() => new Set(items.map((i) => i.ticker)), [items]);
  const suggested = useMemo(
    () =>
      POPULAR_COMPANIES.filter((c) => !followed.has(c.ticker)).slice(
        0,
        MAX_SUGGESTIONS,
      ),
    [followed],
  );
  const sidebarCompanies = useMemo(
    () =>
      items.map(({ ticker, showInFeed }) => ({
        ticker,
        name: companyName(ticker),
        shown: showInFeed,
      })),
    [items],
  );

  /** What every action's answer other than success means for the page. */
  function signedOut(result: WatchlistResult) {
    if (result.ok || result.error !== "unauthenticated") return false;
    router.push("/login");
    return true;
  }

  async function call(run: () => Promise<WatchlistResult>) {
    try {
      return await run();
    } catch {
      return { ok: false, error: "server_error" } as const;
    }
  }

  function setRowError(ticker: string, text: string | null) {
    setRowErrors((current) => {
      const rest = { ...current };
      delete rest[ticker];
      return text === null ? rest : { ...rest, [ticker]: text };
    });
  }

  async function add(raw: string, from: "field" | "chip") {
    if (addingNow.current) return;
    const ticker = normalizeTicker(raw);
    if (!ticker) {
      setMessage({ text: EMPTY_MESSAGE, invalid: true });
      return;
    }
    if (!isValidTicker(ticker)) {
      setMessage({ text: INVALID_MESSAGE, invalid: true });
      return;
    }
    if (followed.has(ticker)) {
      setMessage({
        text: `${ticker} is already on your watchlist.`,
        invalid: false,
      });
      return;
    }
    addingNow.current = true;
    setAdding(true);
    setMessage(null);
    const result = await call(() => actions.addTicker(ticker));
    addingNow.current = false;
    setAdding(false);
    if (result.ok) {
      focusAfter.current = from === "chip" ? "chip" : "field";
      setItems((current) =>
        current.some((i) => i.ticker === ticker)
          ? current
          : [...current, { ticker, showInFeed: true }],
      );
      if (from === "field") setValue("");
      setAnnouncement(`${ticker} added to your watchlist`);
      return;
    }
    if (signedOut(result)) return;
    const text = {
      invalid: INVALID_MESSAGE,
      already_followed: `${ticker} is already on your watchlist.`,
      too_many: LIMIT_MESSAGE,
      not_found: `Couldn't add ${ticker}. Try again.`,
      server_error: `Couldn't add ${ticker}. Try again.`,
      unauthenticated: "",
    }[result.error];
    setMessage({ text, invalid: result.error !== "already_followed" });
  }

  async function toggle(ticker: string) {
    const item = items.find((i) => i.ticker === ticker);
    if (!item || busy.current.has(ticker)) return;
    const show = !item.showInFeed;
    const set = (showInFeed: boolean) =>
      setItems((current) =>
        current.map((i) => (i.ticker === ticker ? { ...i, showInFeed } : i)),
      );
    busy.current.add(ticker);
    setRowError(ticker, null);
    set(show);
    const result = await call(() => actions.setShowInFeed(ticker, show));
    busy.current.delete(ticker);
    if (result.ok) return;
    if (result.error === "not_found") {
      // Another tab removed it; drop it here too (props are not re-read).
      setItems((current) => current.filter((i) => i.ticker !== ticker));
      setRowError(ticker, null);
      setMessage({
        text: `${ticker} is no longer on your watchlist.`,
        invalid: false,
      });
      return;
    }
    set(!show);
    if (!signedOut(result)) {
      setRowError(ticker, `Couldn't update ${ticker}. Try again.`);
    }
  }

  async function remove(ticker: string) {
    const index = items.findIndex((i) => i.ticker === ticker);
    if (index < 0 || busy.current.has(ticker)) return;
    const item = items[index];
    const at = visible.findIndex((i) => i.ticker === ticker);
    const next = at >= 0 ? visible[at + 1] : undefined;
    busy.current.add(ticker);
    setRowError(ticker, null);
    focusAfter.current = next ? { row: next.ticker } : "field";
    setItems((current) => current.filter((i) => i.ticker !== ticker));
    setAnnouncement(`${ticker} removed from your watchlist`);
    const result = await call(() => actions.removeTicker(ticker));
    busy.current.delete(ticker);
    if (result.ok) return;
    setAnnouncement("");
    setItems((current) => {
      const restored = [...current];
      restored.splice(Math.min(index, restored.length), 0, item);
      return restored;
    });
    if (!signedOut(result)) {
      // The search may have hidden the row meanwhile; show its error.
      setQuery("");
      setRowError(ticker, `Couldn't remove ${ticker}. Try again.`);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void add(value, "field");
  }

  return (
    <ComingSoonProvider>
      <AppHeader
        query={query}
        onQueryChange={setQuery}
        firstName={firstName}
        signOutAction={signOutAction}
      />
      <div className="flex">
        <Sidebar
          companies={sidebarCompanies}
          firstName={firstName}
          active="watchlist"
        />
        <main className="min-w-0 flex-1 px-5 pt-6 pb-[calc(4.125rem+env(safe-area-inset-bottom)+2rem)] md:px-10 md:pt-8 md:pb-12">
          <div className="mx-auto grid w-full max-w-[600px] gap-y-6 md:max-w-[680px] xl:max-w-[1090px] xl:grid-cols-[minmax(0,680px)_380px] xl:gap-x-[30px]">
            <div className="flex min-w-0 flex-col gap-5 xl:col-start-1">
              <div className="flex flex-col gap-1.5">
                <h1 className="text-[1.4375rem] font-bold md:text-[1.75rem]">
                  Your watchlist
                </h1>
                <p className="hidden text-xs text-muted-foreground md:block">
                  The companies you follow. Your news feed is built from these
                  tickers.
                </p>
                <p className="text-xs text-muted-foreground md:hidden">
                  Companies you follow. Your feed is built from these.
                </p>
              </div>

              <form
                onSubmit={submit}
                noValidate
                className="flex flex-col gap-2"
              >
                <div className="flex gap-2.5">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      ref={input}
                      value={value}
                      onChange={(event) => {
                        setValue(event.target.value.toUpperCase());
                        setMessage(null);
                      }}
                      aria-label="Add a company or ticker"
                      placeholder="Add a company or ticker"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={6}
                      autoComplete="off"
                      aria-invalid={message?.invalid || undefined}
                      aria-describedby={message ? messageId : undefined}
                      className="h-11 rounded-[11px] bg-card pl-10 md:max-w-[560px] md:pointer-fine:text-sm"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={adding}
                    className="h-11 min-w-[5rem] rounded-[11px] px-4 font-bold md:min-w-[6.75rem]"
                  >
                    + Add
                  </Button>
                </div>
                {message && (
                  <p
                    id={messageId}
                    role={message.invalid ? "alert" : "status"}
                    className={cn(
                      "text-xs",
                      message.invalid
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    {message.text}
                  </p>
                )}
              </form>

              <section aria-label="Following" className="flex flex-col gap-3">
                <div className={cn(LABEL, "flex justify-between uppercase")}>
                  <span>FOLLOWING · {items.length}</span>
                  <span>PAUSED · {paused}</span>
                </div>
                {visible.length > 0 && (
                  <ul aria-label="Companies" className="flex flex-col gap-2.5">
                    {visible.map((item) => (
                      <WatchlistRow
                        key={item.ticker}
                        item={item}
                        error={rowErrors[item.ticker]}
                        onToggle={() => void toggle(item.ticker)}
                        onRemove={() => void remove(item.ticker)}
                        removeRef={(node) => {
                          if (node)
                            removeButtons.current.set(item.ticker, node);
                          else removeButtons.current.delete(item.ticker);
                        }}
                      />
                    ))}
                  </ul>
                )}
                <p className="px-2 py-1 text-center text-xs text-muted-foreground">
                  {items.length === 0
                    ? "You're not following any companies yet"
                    : visible.length === 0
                      ? "No companies match your search."
                      : "Add another company to widen your feed"}
                </p>
              </section>
              <p aria-live="polite" className="sr-only">
                {announcement}
              </p>
            </div>

            {/* Below `xl` these join the column under the list; from `xl` they
                are the right-hand column. */}
            <div className="contents xl:col-start-2 xl:row-start-1 xl:flex xl:flex-col xl:gap-4 xl:self-start">
              <section
                aria-labelledby="watchlist-how"
                className={cn(
                  SURFACE,
                  "hidden flex-col gap-4 p-[22px] md:flex",
                )}
              >
                <h2 id="watchlist-how" className="text-base font-bold">
                  How your watchlist works
                </h2>
                <dl className="flex flex-col gap-2.5 text-sm">
                  <Count label="Companies followed" value={items.length} />
                  <Count label="Paused from feed" value={paused} />
                </dl>
                <Link
                  href="/feed"
                  className={cn(TEXT_LINK, FOCUS_RING, "rounded-sm text-xs")}
                >
                  View news feed <span aria-hidden="true">→</span>
                </Link>
              </section>
              {suggested.length > 0 && (
                <section
                  aria-labelledby="watchlist-suggested"
                  className={cn(
                    "flex flex-col gap-3 md:p-[22px]",
                    "md:rounded-2xl md:border md:bg-card md:text-card-foreground",
                  )}
                >
                  <h2
                    id="watchlist-suggested"
                    className={cn(
                      LABEL,
                      "uppercase md:text-base md:font-bold md:tracking-normal md:text-foreground md:normal-case",
                    )}
                  >
                    Suggested
                    <span className="hidden md:inline"> companies</span>
                  </h2>
                  <div ref={suggestions} className="flex flex-wrap gap-2">
                    {suggested.map(({ ticker }) => (
                      <Button
                        key={ticker}
                        variant="outline"
                        disabled={adding}
                        aria-label={`Add ${ticker}`}
                        onClick={() => void add(ticker, "chip")}
                        className="h-8 rounded-full px-3 text-xs font-bold"
                      >
                        + {ticker}
                      </Button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </main>
      </div>
      <TabBar current="watchlist" />
    </ComingSoonProvider>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}
