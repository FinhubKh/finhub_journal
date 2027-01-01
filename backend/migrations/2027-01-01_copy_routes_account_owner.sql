-- Copy routes/links may only point at terminal accounts owned by the caller.
-- Not applied automatically: run in the SQL editor after review.

begin;

drop policy if exists "copy_routes_owner_all" on public.copy_routes;
create policy "copy_routes_owner_all"
  on public.copy_routes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.terminal_accounts a
      where a.id = master_account_id and a.user_id = auth.uid()
    )
    and exists (
      select 1 from public.terminal_accounts a
      where a.id = copier_account_id and a.user_id = auth.uid()
    )
  );

drop policy if exists "copy_links_owner_all" on public.copy_links;
create policy "copy_links_owner_all"
  on public.copy_links
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.terminal_accounts a
      where a.id = master_account_id and a.user_id = auth.uid()
    )
    and exists (
      select 1 from public.terminal_accounts a
      where a.id = copier_account_id and a.user_id = auth.uid()
    )
  );

commit;
