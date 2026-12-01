-- Strategy Lab: private storage for each strategy's Expert Advisor (EA) file.
-- Path shape: {user_id}/{backtest_id}/{file name}. One EA per strategy (the app replaces it).
-- Clients always upload with Content-Type application/octet-stream (.ex5/.mq5 have no reliable MIME type).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('strategy-eas', 'strategy-eas', false, 10485760, array['application/octet-stream'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Only into a strategy the user owns.
drop policy if exists "Users can upload own strategy EAs" on storage.objects;
create policy "Users can upload own strategy EAs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'strategy-eas'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.strategy_backtests b
      -- objects.name, not name: strategy_backtests has its own name column.
      where b.id::text = (storage.foldername(objects.name))[2]
        and b.user_id = auth.uid()
    )
  );

drop policy if exists "Users can read own strategy EAs" on storage.objects;
create policy "Users can read own strategy EAs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'strategy-eas'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own strategy EAs" on storage.objects;
create policy "Users can update own strategy EAs"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'strategy-eas'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'strategy-eas'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own strategy EAs" on storage.objects;
create policy "Users can delete own strategy EAs"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'strategy-eas'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
