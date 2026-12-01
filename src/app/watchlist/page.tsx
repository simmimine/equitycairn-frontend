import type { Metadata } from "next";
import { Suspense } from "react";

import { WatchlistContent } from "./watchlist-content";

export const metadata: Metadata = {
  title: "Your watchlist | EquityCairn",
  robots: { index: false, follow: false },
};

export default function WatchlistPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="sr-only">
          Loading…
        </p>
      }
    >
      <WatchlistContent />
    </Suspense>
  );
}
