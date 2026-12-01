import { redirect } from "next/navigation";

import { signOut } from "@/app/actions/login";
import { FeedApp } from "@/components/feed/feed-app";
import { requireUser } from "@/lib/auth/session";
import { getFeed } from "@/lib/feed/get-feed";
import { getProfile } from "@/lib/onboarding/store";
import { listWatchlist } from "@/lib/watchlist/store";

/** The watchlist newsfeed: the newest stories `getFeed` has for the user. */
export async function FeedContent() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  if (!profile?.onboardedAt) redirect("/onboarding");

  const feed = await getFeed(await listWatchlist(user.id));
  return (
    // Keyed so filters kept by a hidden route never pass to another user.
    <FeedApp
      key={user.id}
      feed={feed}
      firstName={profile.firstName}
      signOutAction={signOut}
    />
  );
}
