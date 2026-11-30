"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

/**
 * Asks the server for the page again; inert until it answers. Still on screen
 * after that means the retry failed, and it says so.
 */
export function RetryButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tried, setTried] = useState(false);
  // A hidden route keeps its state (Activity): do not come back with this said.
  useLayoutEffect(() => () => setTried(false), []);

  return (
    // The message sits beside the button, or wraps under it. Empty, it has no
    // width, so it stays on the button's line and adds no height.
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        variant="outline"
        className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
        // Not `disabled`: natively it drops keyboard focus, and Base UI's
        // `focusableWhenDisabled` cancels scrolling keys and browser shortcuts.
        aria-disabled={pending}
        onClick={() => {
          if (pending) return;
          setTried(true);
          startTransition(() => router.refresh());
        }}
      >
        {pending ? "Trying…" : "Try again"}
      </Button>
      {/* Always mounted, so that its text arriving is announced. */}
      <p role="status" className="text-xs text-muted-foreground">
        {tried && !pending ? "Still couldn't load your news." : ""}
      </p>
    </div>
  );
}
