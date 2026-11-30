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
    <>
      <Button
        variant="outline"
        className="mt-2 aria-disabled:pointer-events-none aria-disabled:opacity-50"
        disabled={pending}
        // Native `disabled` would drop keyboard focus.
        focusableWhenDisabled
        onClick={() => {
          setTried(true);
          startTransition(() => router.refresh());
        }}
      >
        {pending ? "Trying…" : "Try again"}
      </Button>
      {/* Always mounted, so that its text arriving is announced. */}
      <p role="status" className="sr-only">
        {tried && !pending ? "Still couldn't load your news." : ""}
      </p>
    </>
  );
}
