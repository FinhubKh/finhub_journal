-- Account Overview hero background (mobile): jsonb on trading_accounts + private Storage.

alter table public.trading_accounts
  add column if not exists hero_background jsonb;

comment on column public.trading_accounts.hero_background is
  'Overview balance hero bg: {type:preset|color|image, id?|hex?|path?}. Null = brand default.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'account-hero-bg',
  'account-hero-bg',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path: {user_id}/{account_id}/hero.<ext>
drop policy if exists "Users read own account hero bg" on storage.objects;
create policy "Users read own account hero bg"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'account-hero-bg'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload own account hero bg" on storage.objects;
create policy "Users upload own account hero bg"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'account-hero-bg'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.trading_accounts a
      where a.id::text = (storage.foldername(objects.name))[2]
        and a.user_id = auth.uid()
    )
  );

drop policy if exists "Users update own account hero bg" on storage.objects;
create policy "Users update own account hero bg"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'account-hero-bg'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'account-hero-bg'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own account hero bg" on storage.objects;
create policy "Users delete own account hero bg"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'account-hero-bg'
    and (storage.foldername(name))[1] = auth.uid()::text
  );