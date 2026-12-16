-- Finhub Desk — Tiers foundation: plans, subscriptions, entitlements, account limit.
-- Spec: docs/specs/2026-12-17-tiers-foundation.md. Re-runnable. Test: sh backend/migrations/tests/tiers/run.sh
-- Needs schema_profiles_admin.sql (profiles, is_admin) and 2026-10-23_admin_user_limits.sql (the limit triggers).

begin;

set local lock_timeout = '5s';

-- ── Plans (the one place limits live) ──────────────────────────────────────
-- limits: a JSON null means unlimited. Existing rows are never overwritten (edit plans in a new migration).
create table if not exists public.plans (
  key              text primary key,
  name             text not null,
  sort_order       integer not null,
  list_price_cents integer not null default 0,
  price_cents      integer not null default 0,
  currency         text not null default 'USD',
  billing_interval text check (billing_interval in ('month', 'year', 'once')),
  features         jsonb not null default '{}'::jsonb,
  limits           jsonb not null default '{}'::jsonb
);

insert into public.plans (key, name, sort_order, list_price_cents, price_cents, features, limits) values
  ('basic', 'Basic', 1, 0, 0,
    '{"terminal": true, "ai_advisor_extras": false, "priority_support": false}'::jsonb,
    '{"accounts": 2, "ai_credits_per_day": 3, "chart_layouts": 1, "chart_indicators": 3, "backtests": 12, "trade_images": 20}'::jsonb),
  ('pro', 'Pro', 2, 2000, 1499,
    '{"terminal": true, "ai_advisor_extras": true, "priority_support": false}'::jsonb,
    '{"accounts": 5, "ai_credits_per_day": 20, "chart_layouts": 10, "chart_indicators": 10, "backtests": 25, "trade_images": null}'::jsonb),
  ('ultra', 'Ultra', 3, 25000, 19999,
    '{"terminal": true, "ai_advisor_extras": true, "priority_support": true}'::jsonb,
    '{"accounts": null, "ai_credits_per_day": 60, "chart_layouts": null, "chart_indicators": null, "backtests": null, "trade_images": null}'::jsonb)
on conflict (key) do nothing;

alter table public.plans enable row level security;
drop policy if exists "Anyone can read plans" on public.plans;
create policy "Anyone can read plans" on public.plans for select using (true);
revoke all on public.plans from anon, authenticated;
grant select on public.plans to anon, authenticated;
grant all on public.plans to service_role;

-- ── Subscriptions: one row per user; no row = Basic ────────────────────────
create table if not exists public.subscriptions (
  user_id            uuid primary key references auth.users on delete cascade,
  plan_key           text not null references public.plans (key),
  status             text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  provider           text not null default 'manual',
  provider_ref       text,
  current_period_end timestamptz,
  updated_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
drop policy if exists "Users read own subscription" on public.subscriptions;
create policy "Users read own subscription" on public.subscriptions for select using (auth.uid() = user_id);
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

-- ── Which plan counts right now (internal: reveals other users' plans, so not callable by API roles) ──
create or replace function public.user_plan_key(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.plan_key
       from public.subscriptions s
      where s.user_id = p_user
        and s.status in ('active', 'past_due')
        and (s.current_period_end is null or s.current_period_end > now())),
    'basic')
$$;
revoke all on function public.user_plan_key(uuid) from public, anon, authenticated;

-- ── What the signed-in user may do ─────────────────────────────────────────
create or replace function public.my_entitlements()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_admin   boolean;
  v_sub     public.subscriptions;
  v_key     text;
  v_plan    public.plans;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  v_admin := public.is_admin();
  v_key := public.user_plan_key(v_uid);
  select * into v_sub from public.subscriptions where user_id = v_uid;

  -- Admins get every feature and no limits (the Ultra row) but keep their own plan label.
  select * into v_plan from public.plans where key = case when v_admin then 'ultra' else v_key end;

  return jsonb_build_object(
    'plan_key', v_key,
    'plan_name', (select name from public.plans where key = v_key),
    'status', coalesce(v_sub.status, 'active'),
    'current_period_end', v_sub.current_period_end,
    'is_admin', v_admin,
    'features', v_plan.features,
    'limits', v_plan.limits
  );
end;
$$;
grant execute on function public.my_entitlements() to authenticated;
revoke all on function public.my_entitlements() from public, anon;

-- ── Admin: set a user's plan by hand ───────────────────────────────────────
create or replace function public.admin_set_user_plan(
  target_user_id uuid,
  new_plan_key text,
  period_end timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Forbidden';
  end if;
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'Unknown user';
  end if;
  if not exists (select 1 from public.plans where key = new_plan_key) then
    raise exception 'Unknown plan';
  end if;

  insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end, updated_by)
  values (target_user_id, new_plan_key, 'active', 'manual', period_end, auth.uid())
  on conflict (user_id) do update
    set plan_key = excluded.plan_key,
        status = 'active',
        provider = 'manual',
        current_period_end = excluded.current_period_end,
        updated_by = excluded.updated_by,
        updated_at = now();
end;
$$;
grant execute on function public.admin_set_user_plan(uuid, text, timestamptz) to authenticated;
revoke all on function public.admin_set_user_plan(uuid, text, timestamptz) from public, anon;

-- Plans for the Users table (a separate function so admin_list_users keeps its shape).
create or replace function public.admin_list_user_plans()
returns table (user_id uuid, plan_key text, current_period_end timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Forbidden';
  end if;
  return query
  select p.id, public.user_plan_key(p.id), s.current_period_end
    from public.profiles p
    left join public.subscriptions s on s.user_id = p.id;
end;
$$;
grant execute on function public.admin_list_user_plans() to authenticated;
revoke all on function public.admin_list_user_plans() from public, anon;

-- ── Plans feed the existing limits system (2026-10-23_admin_user_limits.sql) ──
-- Same signature and triggers as before; only the default changes. Order of precedence:
--   1. per-user override (user_limits, set by an admin)  2. the user's plan  3. app_limits / 2 / 12 (fallback).
-- Admins are treated as Ultra. A plan limit of JSON null means unlimited (1000, the column cap).
-- Existing accounts and backtests are never removed; the triggers only block adding more.
create or replace function public.effective_user_limits(p_user_id uuid)
returns table (max_trading_accounts int, max_backtests int)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(
      ul.max_trading_accounts,
      case when pl.limits ? 'accounts' then coalesce((pl.limits ->> 'accounts')::int, 1000) end,
      al.max_trading_accounts, 2),
    coalesce(
      ul.max_backtests,
      case when pl.limits ? 'backtests' then coalesce((pl.limits ->> 'backtests')::int, 1000) end,
      al.max_backtests, 12)
  from (select 1) as one
  left join public.app_limits al on al.id = 1
  left join public.user_limits ul on ul.user_id = p_user_id
  left join public.plans pl on pl.key = case
    when exists (select 1 from public.profiles pr where pr.id = p_user_id and pr.role = 'admin') then 'ultra'
    else public.user_plan_key(p_user_id)
  end;
$$;
revoke all on function public.effective_user_limits(uuid) from public, anon, authenticated;

commit;
