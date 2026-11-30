import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity, Suspense, use, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RetryButton } from "./retry-button";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

/** Content that `refresh` replaces with some still loading, as a route does. */
function Page({ next }: { next: Promise<string> }) {
  const [data, setData] = useState<Promise<string> | null>(null);
  refresh.mockImplementation(() => setData(next));
  return (
    <Suspense fallback="Loading">
      <RetryButton />
      {data && <Data data={data} />}
    </Suspense>
  );
}

function Data({ data }: { data: Promise<string> }) {
  return <p>{use(data)}</p>;
}

const FAILED = "Still couldn't load your news.";

/** A retry that stays pending until `finish` is called. */
function slowRetry() {
  let finish!: (value: string) => void;
  const next = new Promise<string>((resolve) => {
    finish = resolve;
  });
  return { next, finish };
}

const click = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element);
  });

beforeEach(() => {
  refresh.mockReset();
});

describe("RetryButton", () => {
  it("refreshes the route, and stays focusable but inert until that finishes", async () => {
    const { next, finish } = slowRetry();
    render(<Page next={next} />);
    const button = screen.getByRole("button", { name: "Try again" });
    expect(button).not.toHaveAttribute("aria-disabled", "true");
    button.focus();

    await click(button);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(button).toHaveTextContent("Trying…");
    expect(button).toHaveAttribute("aria-disabled", "true");
    // Native `disabled` would drop keyboard focus.
    expect(button).not.toHaveAttribute("disabled");
    expect(button).toHaveFocus();
    expect(button).toHaveClass(
      "aria-disabled:pointer-events-none",
      "aria-disabled:opacity-50",
    );
    await click(button);
    await act(() => userEvent.keyboard("{Enter}"));
    await act(() => userEvent.keyboard(" "));
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => finish("Loaded"));
    expect(screen.getByText("Loaded")).toBeInTheDocument();
    expect(button).toHaveTextContent("Try again");
    expect(button).not.toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
  });

  it("leaves scrolling keys and browser shortcuts alone while pending", async () => {
    const { next, finish } = slowRetry();
    render(<Page next={next} />);
    const button = screen.getByRole("button");
    await click(button);
    expect(button).toHaveAttribute("aria-disabled", "true");

    for (const init of [
      { key: "ArrowDown" },
      { key: "PageDown" },
      { key: "F5" },
      { key: "r", ctrlKey: true },
    ]) {
      // False would mean that the default action was prevented.
      expect(fireEvent.keyDown(button, init), init.key).toBe(true);
    }
    await act(async () => finish("Loaded"));
  });

  it("shows the failure message under or beside the button", async () => {
    render(<RetryButton />);
    const button = screen.getByRole("button");
    const status = screen.getByRole("status");
    // Empty, it stays in the accessibility tree but takes no line of its own.
    expect(status.parentElement).toBe(button.parentElement);
    expect(button.parentElement).toHaveClass("flex", "flex-wrap");

    await click(button);
    expect(status).toHaveTextContent(FAILED);
    expect(status).toHaveClass("text-xs", "text-muted-foreground");
    expect(status).not.toHaveClass("sr-only", "hidden");
  });

  it("announces a retry that left it on screen, each time", async () => {
    const first = slowRetry();
    const { rerender } = render(<Page next={first.next} />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    const button = screen.getByRole("button");

    await click(button);
    expect(status).toBeEmptyDOMElement();
    await act(async () => first.finish("Loaded"));
    // The same node: a region that arrives with its text is not announced.
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(FAILED);

    // Emptied for the next attempt, so the same words are announced again.
    const second = slowRetry();
    rerender(<Page next={second.next} />);
    await click(button);
    expect(status).toBeEmptyDOMElement();
    await act(async () => second.finish("Loaded again"));
    expect(status).toHaveTextContent(FAILED);
  });

  it("forgets a failed retry while its route is hidden", async () => {
    const view = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <RetryButton />
      </Activity>
    );
    const { rerender } = render(view("visible"));
    await click(screen.getByRole("button"));
    expect(screen.getByRole("status")).toHaveTextContent(FAILED);

    rerender(view("hidden"));
    rerender(view("visible"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
