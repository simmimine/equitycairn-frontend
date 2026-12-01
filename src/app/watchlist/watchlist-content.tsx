import { redirect } from "next/navigation";

import { signOut } from "@/app/actions/login";
import {
  addTickerAction,
  removeTickerAction,
  setShowInFeedAction,
} from "@/app/actions/watchlist";
import { WatchlistApp } from "@/components/watchlist/watchlist-app";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/onboarding/store";
import { listWatchlist } from "@/lib/watchlist/store";

/** The user's companies, with a switch for each one's stories in the feed. */
export async function WatchlistContent() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  if (!profile?.onboardedAt) redirect("/onboarding");

  return (
    // Keyed so a typed ticker kept by a hidden route never passes to another user.
    <WatchlistApp
      key={user.id}
      initial={await listWatchlist(user.id)}
      firstName={profile.firstName}
      signOutAction={signOut}
      actions={{
        addTicker: addTickerAction,
        setShowInFeed: setShowInFeedAction,
        removeTicker: removeTickerAction,
      }}
    />
  );
}
