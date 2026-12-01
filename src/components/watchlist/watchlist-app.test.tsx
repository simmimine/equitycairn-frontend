import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WatchlistResult } from "@/app/actions/watchlist";
import { stubMatchMedia, stubResizeObserver } from "@/test-utils/dom-stubs";

import { WatchlistApp, type WatchlistActions } from "./watchlist-app";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const OK: WatchlistResult = { ok: true };
const actions = {
  addTicker: vi.fn(),
  setShowInFeed: vi.fn(),
  removeTicker: vi.fn(),
} satisfies WatchlistActions;

type Entry = { ticker: string; showInFeed: boolean };
const AAPL = { ticker: "AAPL", showInFeed: true };
const NVDA = { ticker: "NVDA", showInFeed: true };
const ZZZZ = { ticker: "ZZZZ", showInFeed: false };

function show(initial: Entry[] = [AAPL, NVDA, ZZZZ]) {
  render(
    <WatchlistApp
      initial={initial}
      firstName="Ann"
      signOutAction={vi.fn()}
      actions={actions}
    />,
  );
  return userEvent.setup();
}

const field = () =>
  screen.getByRole("textbox", { name: "Add a company or ticker" });
const rows = () => within(screen.getByRole("list", { name: "Companies" }));

beforeEach(() => {
  vi.unstubAllGlobals();
  stubMatchMedia();
  stubResizeObserver();
  push.mockReset();
  for (const fn of Object.values(actions)) fn.mockReset().mockResolvedValue(OK);
});

describe("WatchlistApp list", () => {
  it("shows the heading, counts and every company with its name", () => {
    show();
    expect(
      screen.getByRole("heading", { level: 1, name: "Your watchlist" }),
    ).toBeInTheDocument();
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
    expect(screen.getByText("PAUSED · 1")).toBeInTheDocument();
    const [apple] = rows().getAllByRole("listitem");
    expect(apple).toHaveTextContent("AAPL");
    expect(apple).toHaveTextContent("Apple");
    expect(
      screen.getByText("Add another company to widen your feed"),
    ).toBeInTheDocument();
  });

  it("hints when it has no name for a ticker", () => {
    show();
    const zzzz = rows().getAllByRole("listitem")[2];
    expect(zzzz).toHaveTextContent("Name unavailable");
  });

  it("gives the switch and remove button their accessible names", () => {
    show();
    expect(screen.getByRole("switch", { name: "In feed, AAPL" })).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "In feed, ZZZZ" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Remove AAPL" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state with no companies", () => {
    show([]);
    expect(
      screen.getByText("You're not following any companies yet"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Add another company to widen your feed"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("FOLLOWING · 0")).toBeInTheDocument();
  });

  it("marks Watchlist as the current page", () => {
    show();
    const links = screen.getAllByRole("link", { name: /^Watchlist$/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(link).toHaveAttribute("aria-current", "page");
  });

  it("explains the watchlist in the side card", () => {
    show();
    const card = screen.getByRole("region", {
      name: "How your watchlist works",
    });
    expect(card).toHaveTextContent("Companies followed3");
    expect(card).toHaveTextContent("Paused from feed1");
    expect(
      within(card).getByRole("link", { name: /View news feed/ }),
    ).toHaveAttribute("href", "/feed");
  });
});

describe("WatchlistApp suggestions", () => {
  it("offers up to four popular companies that are not followed", () => {
    show();
    const chips = within(
      screen.getByRole("region", { name: /^Suggested/ }),
    ).getAllByRole("button");
    expect(chips).toHaveLength(4);
    for (const chip of chips) {
      expect(chip).not.toHaveAccessibleName(/AAPL|NVDA/);
      expect(chip).toHaveAccessibleName(/^Add /);
    }
  });

  it("adds a company with one tap and the chip goes away", async () => {
    const user = show();
    const region = screen.getByRole("region", { name: /^Suggested/ });
    const chip = within(region).getAllByRole("button")[0];
    const ticker = chip.textContent!.replace(/^\+ /, "");
    await user.click(chip);
    expect(actions.addTicker).toHaveBeenCalledWith(ticker);
    expect(
      await screen.findByRole("switch", { name: `In feed, ${ticker}` }),
    ).toBeChecked();
    expect(
      within(region).queryByRole("button", { name: `Add ${ticker}` }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("FOLLOWING · 4")).toBeInTheDocument();
  });

  it("is hidden when nothing is left to suggest", async () => {
    const { POPULAR_COMPANIES } = await import("@/lib/onboarding/companies");
    show(
      POPULAR_COMPANIES.map((c) => ({ ticker: c.ticker, showInFeed: true })),
    );
    expect(screen.queryByRole("region", { name: /^Suggested/ })).toBeNull();
  });
});

describe("WatchlistApp add field", () => {
  it("has the attributes of a one-ticker field", () => {
    show();
    expect(field()).toHaveAttribute("autocapitalize", "characters");
    expect(field()).toHaveAttribute("autocorrect", "off");
    expect(field()).toHaveAttribute("spellcheck", "false");
    expect(field()).toHaveAttribute("maxlength", "6");
    expect(field()).toHaveAttribute("autocomplete", "off");
  });

  it("upper-cases what is typed", async () => {
    const user = show();
    await user.type(field(), "aapl");
    expect(field()).toHaveValue("AAPL");
  });

  it("upper-cases pasted text", async () => {
    const user = show();
    await user.click(field());
    await user.paste("tsla");
    expect(field()).toHaveValue("TSLA");
  });

  it("adds on Enter, then clears and keeps focus", async () => {
    const user = show();
    await user.type(field(), "tsla{Enter}");
    expect(actions.addTicker).toHaveBeenCalledWith("TSLA");
    expect(
      await screen.findByRole("switch", { name: "In feed, TSLA" }),
    ).toBeChecked();
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
    expect(screen.getByText("FOLLOWING · 4")).toBeInTheDocument();
    // Last in the list.
    const items = rows().getAllByRole("listitem");
    expect(items[items.length - 1]).toHaveTextContent("TSLA");
  });

  it("drops whitespace around a pasted ticker", async () => {
    const user = show();
    await user.click(field());
    await user.paste(" ma ");
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    expect(actions.addTicker).toHaveBeenCalledWith("MA");
  });

  it("says so for an empty field without a request", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    expect(
      screen.getByText("Enter a ticker, for example AAPL."),
    ).toBeInTheDocument();
    expect(actions.addTicker).not.toHaveBeenCalled();
    expect(field()).toHaveAccessibleDescription(
      "Enter a ticker, for example AAPL.",
    );
  });

  it.each(["AAPL1", "A B", "A,B"])("rejects %s as invalid", async (text) => {
    const user = show();
    await user.type(field(), `${text}{Enter}`);
    expect(
      screen.getByText("Tickers are 1–6 letters, like AAPL or BRK.B."),
    ).toBeInTheDocument();
    expect(actions.addTicker).not.toHaveBeenCalled();
    expect(field()).toBeInvalid();
  });

  it("accepts a dotted ticker", async () => {
    const user = show();
    await user.type(field(), "brk.b{Enter}");
    expect(actions.addTicker).toHaveBeenCalledWith("BRK.B");
  });

  it("says a followed company is already there, without a request", async () => {
    const user = show();
    await user.type(field(), "aapl{Enter}");
    expect(
      screen.getByText("AAPL is already on your watchlist."),
    ).toBeInTheDocument();
    expect(actions.addTicker).not.toHaveBeenCalled();
    expect(field()).not.toBeInvalid();
  });

  it("says so when the server reports it as already followed", async () => {
    actions.addTicker.mockResolvedValue({
      ok: false,
      error: "already_followed",
    });
    const user = show();
    await user.type(field(), "tsla{Enter}");
    expect(
      await screen.findByText("TSLA is already on your watchlist."),
    ).toBeInTheDocument();
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
  });

  it("states the limit", async () => {
    actions.addTicker.mockResolvedValue({ ok: false, error: "too_many" });
    const user = show();
    await user.type(field(), "tsla{Enter}");
    expect(
      await screen.findByText("Your watchlist is limited to 50 companies."),
    ).toBeInTheDocument();
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
  });

  it("keeps the value when saving fails", async () => {
    actions.addTicker.mockResolvedValue({ ok: false, error: "server_error" });
    const user = show();
    await user.type(field(), "tsla{Enter}");
    expect(
      await screen.findByText("Couldn't add TSLA. Try again."),
    ).toBeInTheDocument();
    expect(field()).toHaveValue("TSLA");
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
  });

  it("treats a thrown action as a failed save", async () => {
    actions.addTicker.mockRejectedValue(new Error("network"));
    const user = show();
    await user.type(field(), "tsla{Enter}");
    expect(
      await screen.findByText("Couldn't add TSLA. Try again."),
    ).toBeInTheDocument();
  });

  it("sends a signed-out user to login", async () => {
    actions.addTicker.mockResolvedValue({
      ok: false,
      error: "unauthenticated",
    });
    const user = show();
    await user.type(field(), "tsla{Enter}");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("ignores a second submit while the first is in flight", async () => {
    let finish: (r: WatchlistResult) => void = () => {};
    actions.addTicker.mockReturnValue(new Promise((r) => (finish = r)));
    const user = show();
    await user.type(field(), "tsla");
    fireEvent.submit(field().closest("form")!);
    fireEvent.submit(field().closest("form")!);
    expect(actions.addTicker).toHaveBeenCalledTimes(1);
    await act(async () => finish(OK));
  });

  it("clears an error once typing resumes", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(field(), "a");
    expect(
      screen.queryByText("Enter a ticker, for example AAPL."),
    ).not.toBeInTheDocument();
  });
});

describe("WatchlistApp switch", () => {
  it("pauses a company at once and saves it", async () => {
    const user = show();
    await user.click(screen.getByRole("switch", { name: "In feed, AAPL" }));
    expect(
      screen.getByRole("switch", { name: "In feed, AAPL" }),
    ).not.toBeChecked();
    expect(screen.getByText("PAUSED · 2")).toBeInTheDocument();
    expect(actions.setShowInFeed).toHaveBeenCalledWith("AAPL", false);
  });

  it("resumes a paused company", async () => {
    const user = show();
    await user.click(screen.getByRole("switch", { name: "In feed, ZZZZ" }));
    expect(actions.setShowInFeed).toHaveBeenCalledWith("ZZZZ", true);
    expect(screen.getByText("PAUSED · 0")).toBeInTheDocument();
  });

  it("rolls back with a message when saving fails", async () => {
    actions.setShowInFeed.mockResolvedValue({
      ok: false,
      error: "server_error",
    });
    const user = show();
    await user.click(screen.getByRole("switch", { name: "In feed, AAPL" }));
    expect(
      await screen.findByText("Couldn't update AAPL. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "In feed, AAPL" })).toBeChecked();
    expect(screen.getByText("PAUSED · 1")).toBeInTheDocument();
  });

  it("drops a row another tab already removed and says so", async () => {
    actions.setShowInFeed.mockResolvedValue({
      ok: false,
      error: "not_found",
    });
    const user = show();
    await user.click(screen.getByRole("switch", { name: "In feed, AAPL" }));
    expect(
      await screen.findByText("AAPL is no longer on your watchlist."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "In feed, AAPL" })).toBeNull();
    expect(screen.getByText("FOLLOWING · 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add AAPL" }),
    ).toBeInTheDocument();
  });

  it("ignores a second click on its own row while saving, not on other rows", async () => {
    let finish: (r: WatchlistResult) => void = () => {};
    actions.setShowInFeed.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const user = show();
    const aapl = screen.getByRole("switch", { name: "In feed, AAPL" });
    await user.click(aapl);
    await user.click(aapl);
    expect(actions.setShowInFeed).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("switch", { name: "In feed, NVDA" }));
    expect(actions.setShowInFeed).toHaveBeenCalledTimes(2);
    await act(async () => finish(OK));
  });

  it("sends a signed-out user to login and undoes the change", async () => {
    actions.setShowInFeed.mockResolvedValue({
      ok: false,
      error: "unauthenticated",
    });
    const user = show();
    await user.click(screen.getByRole("switch", { name: "In feed, AAPL" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    expect(screen.getByRole("switch", { name: "In feed, AAPL" })).toBeChecked();
  });
});

describe("WatchlistApp remove", () => {
  it("removes the row, updates the counts and announces it", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "Remove ZZZZ" }));
    expect(actions.removeTicker).toHaveBeenCalledWith("ZZZZ");
    expect(screen.queryByRole("switch", { name: "In feed, ZZZZ" })).toBeNull();
    expect(screen.getByText("FOLLOWING · 2")).toBeInTheDocument();
    expect(screen.getByText("PAUSED · 0")).toBeInTheDocument();
    expect(
      screen.getByText("ZZZZ removed from your watchlist"),
    ).toBeInTheDocument();
    expect(
      screen
        .getByText("ZZZZ removed from your watchlist")
        .closest("[aria-live]"),
    ).toHaveAttribute("aria-live", "polite");
  });

  it("moves focus to the next row's Remove button", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "Remove AAPL" }));
    expect(screen.getByRole("button", { name: "Remove NVDA" })).toHaveFocus();
  });

  it("moves focus to the add field after the last row goes", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "Remove ZZZZ" }));
    expect(field()).toHaveFocus();
  });

  it("restores the row in place with a message when removing fails", async () => {
    actions.removeTicker.mockResolvedValue({
      ok: false,
      error: "server_error",
    });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Remove NVDA" }));
    expect(
      await screen.findByText("Couldn't remove NVDA. Try again."),
    ).toBeInTheDocument();
    const items = rows().getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining("AAPL"),
      expect.stringContaining("NVDA"),
      expect.stringContaining("ZZZZ"),
    ]);
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
  });

  it("clears the search so a failed removal's error is visible", async () => {
    let finish: (r: WatchlistResult) => void = () => {};
    actions.removeTicker.mockReturnValue(new Promise((r) => (finish = r)));
    const user = show();
    await user.click(screen.getByRole("button", { name: "Remove AAPL" }));
    await user.type(
      screen.getByRole("searchbox", {
        name: "Search companies, tickers, or stories",
      }),
      "nv",
    );
    await act(async () => finish({ ok: false, error: "server_error" }));
    expect(
      await screen.findByText("Couldn't remove AAPL. Try again."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", {
        name: "Search companies, tickers, or stories",
      }),
    ).toHaveValue("");
  });

  it("ignores a second click while the first is in flight", async () => {
    let finish: (r: WatchlistResult) => void = () => {};
    actions.removeTicker.mockReturnValue(new Promise((r) => (finish = r)));
    const user = show();
    const button = screen.getByRole("button", { name: "Remove AAPL" });
    await user.click(button);
    fireEvent.click(button);
    expect(actions.removeTicker).toHaveBeenCalledTimes(1);
    await act(async () => finish(OK));
  });
});

describe("WatchlistApp header search", () => {
  const search = () =>
    screen.getByRole("searchbox", {
      name: "Search companies, tickers, or stories",
    });

  it("filters rows by ticker, case-insensitively", async () => {
    const user = show();
    await user.type(search(), "nv");
    const items = rows().getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("NVDA");
  });

  it("filters rows by company name", async () => {
    const user = show();
    await user.type(search(), "apple");
    const items = rows().getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("AAPL");
  });

  it("keeps the counts on the full list and says when nothing matches", async () => {
    const user = show();
    await user.type(search(), "qqq");
    expect(
      screen.getByText("No companies match your search."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Companies" })).toBeNull();
    expect(screen.getByText("FOLLOWING · 3")).toBeInTheDocument();
    expect(screen.getByText("PAUSED · 1")).toBeInTheDocument();
    expect(
      screen.queryByText("Add another company to widen your feed"),
    ).not.toBeInTheDocument();
  });

  it("does not touch the add field", async () => {
    const user = show();
    await user.type(search(), "nv");
    await user.type(field(), "tsla{Enter}");
    expect(actions.addTicker).toHaveBeenCalledWith("TSLA");
    expect(search()).toHaveValue("nv");
  });

  it("moves focus to the next visible row after Remove", async () => {
    const user = show();
    await user.type(search(), "a"); // AAPL, NVDA
    await user.click(screen.getByRole("button", { name: "Remove AAPL" }));
    expect(screen.getByRole("button", { name: "Remove NVDA" })).toHaveFocus();
  });

  it("moves focus to the add field when no visible row follows", async () => {
    const user = show();
    await user.type(search(), "a");
    await user.click(screen.getByRole("button", { name: "Remove NVDA" }));
    expect(field()).toHaveFocus();
  });
});
