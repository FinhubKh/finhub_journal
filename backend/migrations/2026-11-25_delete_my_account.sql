-- Self-service account deletion (required by the App Store and Google Play for
-- apps that let people sign up). Deletes the caller's own auth user; journal
-- data goes with it through the existing ON DELETE CASCADE foreign keys, the
-- same path as admin_delete_user.
--
-- Storage files (trade screenshots) are removed by the app through the Storage
-- API before it calls this, because Supabase blocks direct deletes from
-- storage.objects.
--
-- Run in Supabase SQL Editor or:
--   supabase db query --linked -f backend/migrations/2026-11-25_delete_my_account.sql
-- Safe to re-run.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  -- Admins manage the platform; keep one from removing itself by accident.
  if public.is_admin() then
    raise exception 'Admin accounts cannot be deleted from the app';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
