-- Ensure every trading_accounts insert/update gets a unique, non-empty per-user slug.
-- Fixes 23505 (trading_accounts_user_id_slug_key) when:
--   1) A user creates two accounts with the same or punctuation-equivalent name
--      (e.g. "Lirunex" and "Lirunex", or "ST Markets" and "ST-Markets").
--   2) A user names two accounts in Khmer / non-ASCII characters (where client-side
--      ASCII slug stripping previously produced "" for both).
--
-- Run via:
--   supabase db query --linked -f backend/migrations/2026-12-15_trading_account_unique_slug.sql
-- Safe to re-run.

create or replace function public.ensure_unique_trading_account_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_slug text;
  candidate text;
  suffix integer := 2;
begin
  -- Preserve unchanged non-empty slug on updates that did not rename the account.
  if tg_op = 'UPDATE'
     and new.slug is not distinct from old.slug
     and new.name is not distinct from old.name
     and coalesce(new.slug, '') <> '' then
    return new;
  end if;

  -- Serialize per-user slug allocation so concurrent inserts cannot collide.
  perform pg_advisory_xact_lock(
    hashtext('trading_account_slug:' || coalesce(new.user_id::text, ''))
  );

  base_slug := regexp_replace(
    lower(trim(coalesce(nullif(new.slug, ''), new.name, ''))),
    '[^a-z0-9]+',
    '-',
    'g'
  );
  base_slug := regexp_replace(base_slug, '^-+|-+$', '', 'g');
  if base_slug = '' then
    base_slug := 'account';
  end if;

  candidate := base_slug;
  while exists (
    select 1
    from public.trading_accounts ta
    where ta.user_id = new.user_id
      and ta.slug = candidate
      and (tg_op = 'INSERT' or ta.id <> new.id)
  ) loop
    candidate := base_slug || '-' || suffix;
    suffix := suffix + 1;
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

drop trigger if exists trg_ensure_unique_trading_account_slug on public.trading_accounts;
create trigger trg_ensure_unique_trading_account_slug
  before insert or update of slug, name
  on public.trading_accounts
  for each row
  execute function public.ensure_unique_trading_account_slug();
