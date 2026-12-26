-- Finhub Desk — paying for plans with CutLuy (KHQR). Spec: docs/specs/2026-12-20-tier-payments-cutluy.md.
-- Re-runnable. Test: sh backend/migrations/tests/payments/run.sh
-- Needs 2026-12-17_tiers.sql (plans, subscriptions, user_plan_key) and 2026-12-19_plans_yearly_prices.sql.

begin;

set local lock_timeout = '5s';

-- ── One row per QR we create ───────────────────────────────────────────────
-- id is our order id: CutLuy's reference_id and idempotency_key. amount = price - credit (what the QR asks for).
-- period_start/period_end: what this payment bought (never rewritten). ended_at/ended_by: a plan switch cut it short.
-- review_reason: paid but not applied (no period); review/refund by hand. lower_plan, stale_credit, no_end_date are
-- set by apply_payment; mismatch and gave_up by the Edge Function (CutLuy said paid, but we could not apply it).
create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users on delete cascade,
  plan_key      text not null references public.plans (key),
  interval      text not null check (interval in ('month', 'year')),
  price_cents   integer not null check (price_cents >= 0),
  credit_cents  integer not null default 0 check (credit_cents >= 0),
  amount_cents  integer not null check (amount_cents >= 1),
  credit_from_plan text references public.plans (key),
  currency      text not null default 'USD',
  cutluy_id     text unique,
  status        text not null default 'pending' check (status in ('pending', 'scanned', 'paid', 'expired', 'failed')),
  qr_string     text,
  checkout_url  text,
  period_start  timestamptz,
  period_end    timestamptz,
  bonus_seconds bigint not null default 0,
  ended_at      timestamptz,
  ended_by      uuid references public.payments (id) on delete set null,
  review_reason text,
  paid_at       timestamptz,
  applied_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.payments add column if not exists credit_from_plan text references public.plans (key);
alter table public.payments add column if not exists bonus_seconds bigint not null default 0;
alter table public.payments add column if not exists ended_at timestamptz;
alter table public.payments add column if not exists ended_by uuid references public.payments (id) on delete set null;
alter table public.payments add column if not exists review_reason text;
create index if not exists payments_user_created_idx on public.payments (user_id, created_at desc);
create index if not exists payments_open_claim_idx on public.payments (updated_at)
  where applied_at is null and review_reason is null and cutluy_id is not null;

-- Money rules the rows must keep, whoever writes them.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payments_amount_is_price_minus_credit') then
    alter table public.payments add constraint payments_amount_is_price_minus_credit
      check (amount_cents = price_cents - credit_cents);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_amount_floor') then
    alter table public.payments add constraint payments_amount_floor
      check (amount_cents >= least(price_cents, 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_credit_has_plan') then
    alter table public.payments add constraint payments_credit_has_plan
      check ((credit_cents = 0) = (credit_from_plan is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_currency_usd') then
    alter table public.payments add constraint payments_currency_usd check (currency = 'USD');
  end if;
end $$;
-- Dropped and added every run, so a new reason only needs a new list here.
alter table public.payments drop constraint if exists payments_review_reason_check;
alter table public.payments add constraint payments_review_reason_check
  check (review_reason is null or review_reason in ('lower_plan', 'stale_credit', 'no_end_date', 'mismatch', 'gave_up'));

-- Paid is final: once a payment is paid its status never changes again.
create or replace function public._payments_paid_is_final()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'paid' and new.status is distinct from 'paid' then
    raise exception 'Payment % is paid; its status cannot change to %', old.id, new.status;
  end if;
  return new;
end;
$$;
revoke all on function public._payments_paid_is_final() from public, anon, authenticated;
drop trigger if exists payments_paid_is_final on public.payments;
create trigger payments_paid_is_final before update of status on public.payments
  for each row execute function public._payments_paid_is_final();

alter table public.payments enable row level security;
drop policy if exists "Users read own payments" on public.payments;
create policy "Users read own payments" on public.payments for select using (auth.uid() = user_id);
revoke all on public.payments from anon, authenticated;
-- Users read only the columns the web app shows (src/api/billing.js PAYMENT_COLUMNS), not CutLuy ids or QR data.
revoke select on public.payments from authenticated;
grant select (id, plan_key, interval, price_cents, credit_cents, amount_cents, status, period_end, review_reason, created_at)
  on public.payments to authenticated;
grant all on public.payments to service_role;

-- ── One row per webhook delivery; a repeat delivery is a no-op ─────────────
create table if not exists public.payment_events (
  id               bigserial primary key,
  cutluy_id        text not null,
  event            text not null,
  body             jsonb not null default '{}'::jsonb,
  received_at      timestamptz not null default now(),
  processed_at     timestamptz,
  attempts         integer not null default 0,
  next_attempt_at  timestamptz not null default now(),
  last_error       text,
  unique (cutluy_id, event)
);
create index if not exists payment_events_due_idx on public.payment_events (next_attempt_at) where processed_at is null;

alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;
grant all on public.payment_events to service_role;
revoke all on sequence public.payment_events_id_seq from anon, authenticated;
grant usage, select on sequence public.payment_events_id_seq to service_role;

-- ── The sweep's work queues (Edge Function, service role) ──────────────────
-- Due webhook events, oldest first. Claiming leases them (next_attempt_at moves p_lease_seconds ahead, at least 1) so a
-- concurrent sweep skips them; attempts is left to the caller, which counts it when it records the outcome.
create or replace function public.claim_payment_events(p_limit int, p_lease_seconds int)
returns setof public.payment_events
language sql
volatile
security definer
set search_path = public
as $$
  with due as (
    select id
      from public.payment_events
     where processed_at is null
       and next_attempt_at <= now()
     order by next_attempt_at, id
     limit p_limit
     for update skip locked
  )
  update public.payment_events e
     set next_attempt_at = now() + make_interval(secs => greatest(p_lease_seconds, 1))
    from due
   where e.id = due.id
  returning e.*
$$;
revoke all on function public.claim_payment_events(int, int) from public, anon, authenticated;
grant execute on function public.claim_payment_events(int, int) to service_role;

-- Payments to re-check with CutLuy, least recently checked first: open QRs from 2 minutes to 24 hours old, and
-- expired/failed ones under an hour old (a late payment), not applied, not under review, not checked in the last
-- p_min_gap_seconds (at least 1). Claiming sets updated_at = now(), which is also the "last checked" mark.
create or replace function public.claim_open_payments(p_limit int, p_min_gap_seconds int)
returns setof public.payments
language sql
volatile
security definer
set search_path = public
as $$
  with due as (
    select id
      from public.payments
     where cutluy_id is not null
       and applied_at is null
       and review_reason is null
       and updated_at <= now() - make_interval(secs => greatest(p_min_gap_seconds, 1))
       and ((status in ('pending', 'scanned')
             and created_at between now() - interval '24 hours' and now() - interval '2 minutes')
         or (status in ('expired', 'failed') and created_at > now() - interval '1 hour'))
     order by updated_at, id
     limit p_limit
     for update skip locked
  )
  update public.payments p
     set updated_at = now()
    from due
   where p.id = due.id
  returning p.*
$$;
revoke all on function public.claim_open_payments(int, int) from public, anon, authenticated;
grant execute on function public.claim_open_payments(int, int) to service_role;

-- ── Unused value of a user's paid periods of one plan (internal) ───────────
-- For each running paid period of p_plan: amount_cents x the unused share of its length, summed, rounded down.
-- A period runs until coalesce(ended_at, period_end). Hand-set (non-cutluy) subscriptions are worth nothing.
create or replace function public._billing_unused_cents(p_user uuid, p_plan text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not exists (select 1 from public.subscriptions s where s.user_id = p_user and s.provider = 'cutluy') then 0::bigint
    else (
      select coalesce(floor(sum(
               p.amount_cents::numeric
               * extract(epoch from (coalesce(p.ended_at, p.period_end) - greatest(p.period_start, now())))
               / nullif(extract(epoch from (p.period_end - p.period_start)), 0))), 0)::bigint
        from public.payments p
       where p.user_id = p_user
         and p.plan_key = p_plan
         and p.status = 'paid'
         and p.applied_at is not null
         and p.period_start is not null
         and coalesce(p.ended_at, p.period_end) > now())
  end
$$;
revoke all on function public._billing_unused_cents(uuid, text) from public, anon, authenticated;
grant execute on function public._billing_unused_cents(uuid, text) to service_role;

-- ── What a plan costs this user right now ──────────────────────────────────
-- Same plan: renewal, full price. Higher plan: the unused value of the current plan comes off, up to price - $1;
-- whatever is left over (bonus_cents) is added as extra time when the payment is applied.
-- Lower plan while a higher one runs: refused. A paid plan with no end date (hand-set): nothing can be bought.
-- At least $1 is charged (or the whole price, under $1).
create or replace function public.billing_quote(p_user uuid, p_plan text, p_interval text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_target  public.plans;
  v_key     text := public.user_plan_key(p_user);
  v_current public.plans;
  v_sub     public.subscriptions;
  v_price   integer;
  v_unused  bigint := 0;
  v_credit  integer;
  v_amount  integer;
begin
  if p_interval is null or p_interval not in ('month', 'year') then
    return jsonb_build_object('ok', false, 'reason', 'bad_interval');
  end if;
  select * into v_target from public.plans where key = p_plan;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;
  v_price := case when p_interval = 'year'
    then coalesce(v_target.yearly_price_cents, v_target.price_cents * 10)
    else v_target.price_cents end;
  if coalesce(v_price, 0) <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'free_plan');
  end if;

  select * into v_current from public.plans where key = v_key;
  select * into v_sub from public.subscriptions where user_id = p_user;

  if v_key <> 'basic' and v_sub.current_period_end is null then
    return jsonb_build_object('ok', false, 'reason', 'no_end_date', 'current_plan', v_key);
  end if;
  if v_target.sort_order < v_current.sort_order then
    return jsonb_build_object('ok', false, 'reason', 'downgrade',
      'current_plan', v_key, 'current_period_end', v_sub.current_period_end);
  end if;

  if v_target.sort_order > v_current.sort_order and v_key <> 'basic' then
    v_unused := public._billing_unused_cents(p_user, v_key);
  end if;

  v_amount := greatest(v_price - v_unused, least(v_price, 100));
  v_credit := v_price - v_amount;
  return jsonb_build_object('ok', true, 'price_cents', v_price, 'credit_cents', v_credit,
    'amount_cents', v_amount, 'bonus_cents', greatest(v_unused - v_credit, 0), 'current_plan', v_key);
end;
$$;
revoke all on function public.billing_quote(uuid, text, text) from public, anon, authenticated;
grant execute on function public.billing_quote(uuid, text, text) to service_role;

-- ── Switch a paid plan on (exactly once) ───────────────────────────────────
-- Same plan still running: the new period starts where the current one ends. Otherwise it starts now.
-- Switching plans (also from Basic after a lapse or an admin change) ends every other still-running period
-- (ended_at = now(), ended_by = this payment; period_start/period_end stay as bought), so that time is never
-- credited later. Unused value of the old plan beyond this payment's credit (a renewal paid after the quote, or
-- value over the credit cap) is not lost: it lengthens the new period at the new plan's rate (bonus_seconds).
-- A payment the Edge Function already flagged for review (review_reason set, e.g. mismatch or gave_up) is left
-- exactly as it is: returns null, changes nothing.
-- Returns null for "paid but not applied; review/refund by hand", recorded as paid with no period and a
-- review_reason: lower_plan (paid while a higher plan runs, a QR made before an upgrade), stale_credit (the plan
-- changed since the discounted QR was made), no_end_date (the current plan is a paid plan with no end date, set
-- by hand: a period would shorten it or replace it).
create or replace function public.apply_payment(p_order uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay     public.payments;
  v_sub     public.subscriptions;
  v_key     text;
  v_rank    integer;
  v_cur     integer;
  v_start   timestamptz;
  v_end     timestamptz;
  v_reason  text;
  v_excess  bigint := 0;
  v_bonus   bigint := 0;
begin
  select * into v_pay from public.payments where id = p_order for update;
  if not found then
    raise exception 'Unknown payment';
  end if;
  if v_pay.applied_at is not null then
    return v_pay.period_end;
  end if;
  if v_pay.review_reason is not null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('apply_payment:' || v_pay.user_id::text, 0));
  select * into v_sub from public.subscriptions where user_id = v_pay.user_id for update;
  v_key := public.user_plan_key(v_pay.user_id);
  select sort_order into v_rank from public.plans where key = v_pay.plan_key;
  select sort_order into v_cur from public.plans where key = v_key;

  if v_pay.credit_cents > 0 and v_pay.credit_from_plan is distinct from v_key then
    v_reason := 'stale_credit';
  elsif v_rank < v_cur then
    v_reason := 'lower_plan';
  elsif v_key <> 'basic' and v_sub.current_period_end is null then
    v_reason := 'no_end_date';
  end if;
  if v_reason is not null then
    update public.payments
       set status = 'paid', paid_at = coalesce(paid_at, now()), applied_at = now(), review_reason = v_reason,
           updated_at = now()
     where id = p_order;
    return null;
  end if;

  if v_key = v_pay.plan_key and v_sub.current_period_end > now() then
    v_start := v_sub.current_period_end;
  else
    v_start := now();
  end if;
  v_end := v_start + case v_pay.interval when 'year' then interval '1 year' else interval '1 month' end;

  if v_key <> v_pay.plan_key then
    v_excess := greatest(public._billing_unused_cents(v_pay.user_id, v_key) - v_pay.credit_cents, 0);
    if v_excess > 0 and v_pay.price_cents > 0 then
      v_bonus := floor(extract(epoch from (v_end - v_start)) * v_excess / v_pay.price_cents)::bigint;
      v_end := v_end + make_interval(secs => v_bonus);
    end if;
    update public.payments
       set ended_at = now(), ended_by = p_order, updated_at = now()
     where user_id = v_pay.user_id and id <> p_order and applied_at is not null
       and ended_at is null and period_end > now();
  end if;

  insert into public.subscriptions (user_id, plan_key, status, provider, provider_ref, current_period_end, updated_by)
  values (v_pay.user_id, v_pay.plan_key, 'active', 'cutluy', v_pay.cutluy_id, v_end, null)
  on conflict (user_id) do update
    set plan_key = excluded.plan_key,
        status = 'active',
        provider = 'cutluy',
        provider_ref = excluded.provider_ref,
        current_period_end = excluded.current_period_end,
        updated_by = null,
        updated_at = now();

  update public.payments
     set status = 'paid', paid_at = coalesce(paid_at, now()), applied_at = now(),
         period_start = v_start, period_end = v_end, bonus_seconds = v_bonus, updated_at = now()
   where id = p_order;
  return v_end;
end;
$$;
revoke all on function public.apply_payment(uuid) from public, anon, authenticated;
grant execute on function public.apply_payment(uuid) to service_role;

commit;
