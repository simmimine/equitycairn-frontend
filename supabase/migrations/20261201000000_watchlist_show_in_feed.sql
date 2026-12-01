-- Watchlist page: let a user pause a company without removing it.
alter table public.watchlist_items
  add column show_in_feed boolean not null default true;

-- Only this column may be changed, and only on the user's own rows.
grant update (show_in_feed) on table public.watchlist_items to authenticated;

create policy watchlist_update_own on public.watchlist_items
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
