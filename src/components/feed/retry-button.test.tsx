import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense, use, useState } from "react";
import { describe, expect, it, vi } from "vitest";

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

describe("RetryButton", () => {
  it("refreshes the route and is disabled until that finishes", async () => {
    let finish!: (value: string) => void;
    const next = new Promise<string>((resolve) => {
      finish = resolve;
    });
    render(<Page next={next} />);
    const button = screen.getByRole("button", { name: "Try again" });
    expect(button).toBeEnabled();

    await act(async () => {
      fireEvent.click(button);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();

    await act(async () => finish("Loaded"));
    expect(screen.getByText("Loaded")).toBeInTheDocument();
    expect(button).toBeEnabled();
  });
});
