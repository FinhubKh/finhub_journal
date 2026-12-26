-- Notify ops Telegram chat whenever a new user registers (Web, Mobile, email, or OAuth).
-- Uses pg_net -> Supabase Edge Function `notify-new-user` so TELEGRAM_BOT_TOKEN
-- stays exclusively in Edge Function secrets (never stored in pg_net request queues).
--
-- Prerequisites (one-time, never commit secrets to git):
--   1. supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... NOTIFY_NEW_USER_SECRET=...
--   2. supabase functions deploy notify-new-user --project-ref eetscgfsqppcwlrzfiqh
--   3. Vault secret `notify_new_user_secret` (same value as NOTIFY_NEW_USER_SECRET);
--      `markets_functions_url` already holds https://<ref>.supabase.co/functions/v1.
--
-- Until the Vault secrets exist, the trigger no-ops silently and NEVER blocks signup.

create extension if not exists pg_net with schema extensions;

-- Also capture Google OAuth full_name / name when creating public.profiles.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_name text;
begin
  resolved_name := coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data->>'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'New Trader'
  );

  insert into public.profiles (id, email, display_name, role)
  values (new.id, new.email, resolved_name, 'user')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.notify_telegram_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  fn_base_url text;
  fn_secret text;
  resolved_name text;
  provider_name text;
  user_total bigint;
begin
  begin
    select decrypted_secret into fn_base_url
      from vault.decrypted_secrets
      where name = 'markets_functions_url';
    select decrypted_secret into fn_secret
      from vault.decrypted_secrets
      where name = 'notify_new_user_secret';
  exception when others then
    return new;
  end;

  if fn_base_url is null or fn_secret is null then
    return new;
  end if;

  resolved_name := coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data->>'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'New Trader'
  );

  provider_name := coalesce(
    nullif(trim(coalesce(new.raw_app_meta_data->>'provider', '')), ''),
    'email'
  );

  begin
    select count(*) into user_total from auth.users;
  exception when others then
    user_total := null;
  end;

  begin
    perform net.http_post(
      url := rtrim(fn_base_url, '/') || '/notify-new-user',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', fn_secret
      ),
      body := jsonb_build_object(
        'user_id', new.id,
        'display_name', resolved_name,
        'email', new.email,
        'provider', provider_name,
        'total_users', user_total,
        'created_at', new.created_at
      ),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Never block or fail user registration if notification queuing errors.
    null;
  end;

  return new;
end;
$$;

revoke all on function public.notify_telegram_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_notify_telegram on auth.users;
create trigger on_auth_user_created_notify_telegram
  after insert on auth.users
  for each row execute function public.notify_telegram_new_user();
