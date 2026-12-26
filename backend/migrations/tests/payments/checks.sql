\set u1 '00000000-0000-0000-0000-000000000001'
\set u2 '00000000-0000-0000-0000-000000000002'
\set u3 '00000000-0000-0000-0000-000000000003'
\set u4 '00000000-0000-0000-0000-000000000004'
\set u5 '00000000-0000-0000-0000-000000000005'
\set u6 '00000000-0000-0000-0000-000000000006'
\set u7 '00000000-0000-0000-0000-000000000007'
\set u8 '00000000-0000-0000-0000-000000000008'
\set u9 '00000000-0000-0000-0000-000000000009'
\set u10 '00000000-0000-0000-0000-000000000010'
\set u11 '00000000-0000-0000-0000-000000000011'
\set u12 '00000000-0000-0000-0000-000000000012'
\set u13 '00000000-0000-0000-0000-000000000013'
\set admin '00000000-0000-0000-0000-0000000000ad'

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.near(a timestamptz, b timestamptz, secs numeric default 120) returns boolean language sql as $$
  select abs(extract(epoch from (a - b))) < secs $$;
-- Seconds in one month from now (what apply_payment converts bonus value against).
create function pg_temp.month_secs() returns numeric language sql as $$
  select extract(epoch from ((now() + interval '1 month') - now())) $$;
-- A QR made the way the checkout route makes it: amounts from billing_quote.
create function pg_temp.quote_insert(p_id uuid, p_user uuid, p_plan text, p_interval text, p_cutluy text)
returns jsonb language plpgsql as $$
declare q jsonb := public.billing_quote(p_user, p_plan, p_interval);
begin
  if (q ->> 'ok')::boolean is not true then raise exception 'FAIL: no quote for %: %', p_plan, q; end if;
  insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
  values (p_id, p_user, p_plan, p_interval, (q ->> 'price_cents')::int, (q ->> 'credit_cents')::int,
          case when (q ->> 'credit_cents')::int > 0 then q ->> 'current_plan' end, (q ->> 'amount_cents')::int, p_cutluy);
  return q;
end $$;

-- A plan priced under $1, ranked above Ultra, only for the floor checks.
insert into public.plans (key, name, sort_order, price_cents) values ('mini', 'Mini', 4, 50);

-- ── The server (service role) ──────────────────────────────────────────────
set role service_role;

select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') = '{"ok": true, "price_cents": 999, "credit_cents": 0, "amount_cents": 999, "bonus_cents": 0, "current_plan": "basic"}'::jsonb, 'basic -> pro monthly is full price');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'year') ->> 'amount_cents')::int = 9999, 'pro yearly is 9999');
select pg_temp.expect(public.billing_quote(:'u1', 'basic', 'month') ->> 'reason' = 'free_plan', 'basic cannot be bought');
select pg_temp.expect(public.billing_quote(:'u1', 'gold', 'month') ->> 'reason' = 'unknown_plan', 'unknown plan refused');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'week') ->> 'reason' = 'bad_interval', 'unknown interval refused');

-- First payment: Pro monthly starts now.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000001', :'u1', 'pro', 'month', 999, 999, 'c1');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect((select plan_key = 'pro' and provider = 'cutluy' and provider_ref = 'c1' and status = 'active'
  from public.subscriptions where user_id = :'u1'), 'payment switches the plan on');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month'), 'monthly runs one month');
select pg_temp.expect((select status = 'paid' and applied_at is not null and paid_at is not null and review_reason is null and bonus_seconds = 0
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'payment marked paid and applied');

-- Applying twice changes nothing.
do $$
declare first_end timestamptz; second_end timestamptz;
begin
  select current_period_end into first_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000000001';
  second_end := public.apply_payment('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.expect(second_end = first_end, 'second apply returns the stored end');
  perform pg_temp.expect((select current_period_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000000001') = first_end, 'second apply does not extend');
end $$;

-- Early renewal (yearly) adds a year on top of the running month.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000002', :'u1', 'pro', 'year', 9999, 9999, 'c2');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000002');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month' + interval '1 year'), 'renewal stacks on the current end');
select pg_temp.expect((select period_start from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000002')
  = (select period_end from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'renewal starts where the last period ends');

-- Upgrade to Ultra: the unused Pro time (almost all of 999 + all of 9999) comes off.
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int between 10990 and 10998, 'unused pro time is credited');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'amount_cents')::int
  = 19999 - (public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int, 'amount = price - credit');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'bonus_cents')::int = 0, 'under the cap: no bonus');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'credit_cents')::int = 0, 'renewal gets no credit');

-- A Pro QR made before the upgrade, paid after it.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000004', :'u1', 'pro', 'month', 999, 999, 'c4');

select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000003', :'u1', 'ultra', 'month', 'c3');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000003');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'upgrade switches to ultra');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month'), 'upgrade starts today');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'reason' = 'downgrade', 'no downgrade while ultra runs');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'current_plan' = 'ultra', 'downgrade names the current plan');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'current_period_end')::timestamptz
  = (select current_period_end from public.subscriptions where user_id = :'u1'), 'downgrade returns the current period end');

select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000004') is null, 'lower plan paid during a higher one: no period');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'lower plan does not replace ultra');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'lower_plan'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000004'), 'lower plan payment is recorded as paid, for review');

-- The upgrade ended the Pro periods (so that time cannot be credited again) and kept what each one bought.
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(ended_at, now()) and ended_at <= now()
    and ended_by = 'aaaaaaaa-0000-0000-0000-000000000003')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')), 'upgrade ends the pro periods');
select pg_temp.expect((select pg_temp.near(period_start, now() + interval '1 month') and pg_temp.near(period_end, now() + interval '1 month' + interval '1 year')
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'an ended period keeps what it bought');

-- Ended periods are worth nothing, even while the subscription is still on their plan.
update public.subscriptions set plan_key = 'pro' where user_id = :'u1';
select pg_temp.expect(public.billing_quote(:'u1', 'ultra', 'month') ->> 'current_plan' = 'pro'
  and (public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int = 0, 'ended periods give no credit');
update public.subscriptions set plan_key = 'ultra' where user_id = :'u1';

update public.subscriptions set current_period_end = now() - interval '1 day' where user_id = :'u1';
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000007', :'u1', 'pro', 'month', 999, 999, 'c7');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000007');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'pro', 'back on pro after the lapse');
select pg_temp.expect((select bool_and(ended_by = 'aaaaaaaa-0000-0000-0000-000000000003')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')), 'an ended period is not ended again');
select pg_temp.expect((select ended_by = 'aaaaaaaa-0000-0000-0000-000000000007'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 'the lapse-then-pro switch ends the running ultra period');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int between 990 and 999, 'credit only from the new pro period, not the old yearly one');

-- Two discounted Ultra QRs made while on Pro: only the first one paid is applied.
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000008', :'u1', 'ultra', 'month', 'c8');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000009', :'u1', 'ultra', 'year', 'c9');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000008');
select pg_temp.expect((select plan_key = 'ultra' and pg_temp.near(current_period_end, now() + interval '1 month')
  from public.subscriptions where user_id = :'u1'), 'first discounted QR upgrades for one month');
select current_period_end as ultra_end from public.subscriptions where user_id = :'u1' \gset
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000009') is null, 'second discounted QR is not applied');
select pg_temp.expect((select current_period_end from public.subscriptions where user_id = :'u1') = :'ultra_end'::timestamptz, 'second discounted QR does not extend');
select pg_temp.expect((select status = 'paid' and paid_at is not null and applied_at is not null and period_start is null and period_end is null
    and review_reason = 'stale_credit'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000009'), 'second discounted QR is recorded as paid, for review');

-- The $1 floor: credit larger than the price. The value over the cap is quoted as bonus.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000005', :'u2', 'pro', 'year', 30000, 30000, 'c5');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000005');
select public.billing_quote(:'u2', 'ultra', 'month') as q2 \gset
select pg_temp.expect((:'q2'::jsonb - 'bonus_cents') = '{"ok": true, "price_cents": 19999, "credit_cents": 19899, "amount_cents": 100, "current_plan": "pro"}'::jsonb, 'at least $1 is charged');
select pg_temp.expect((:'q2'::jsonb ->> 'bonus_cents')::int between 10095 and 10101, 'value over the cap is quoted as bonus');

-- A lapsed plan: renewing starts today, not at the old end.
update public.subscriptions set current_period_end = now() - interval '3 days' where user_id = :'u2';
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000006', :'u2', 'pro', 'month', 999, 999, 'c6');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u2'), now() + interval '1 month'), 'lapsed plan restarts today');

-- A hand-set plan with no end date.
insert into public.subscriptions (user_id, plan_key, status, provider) values (:'u3', 'pro', 'active', 'manual');
select pg_temp.expect(public.billing_quote(:'u3', 'pro', 'month') ->> 'reason' = 'no_end_date', 'no end date: nothing to renew');
select pg_temp.expect(public.billing_quote(:'u3', 'ultra', 'month') = '{"ok": false, "reason": "no_end_date", "current_plan": "pro"}'::jsonb, 'no end date: no upgrade either');
-- A Pro QR paid anyway (made before the admin change): kept for review, the open-ended plan is not shortened.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000015', :'u3', 'pro', 'month', 999, 999, 'c15');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000015') is null, 'same plan as an open-ended plan: no period');
select pg_temp.expect((select plan_key = 'pro' and provider = 'manual' and current_period_end is null
  from public.subscriptions where user_id = :'u3'), 'open-ended plan is not shortened');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'no_end_date'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000015'), 'open-ended plan payment is recorded as paid, for review');
-- An Ultra QR paid over it (made before the admin change): kept for review, the open-ended plan is not replaced.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000016', :'u3', 'ultra', 'month', 19999, 19999, 'c16');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000016') is null, 'upgrade over an open-ended plan: no period');
select pg_temp.expect((select plan_key = 'pro' and provider = 'manual' and current_period_end is null
  from public.subscriptions where user_id = :'u3'), 'open-ended plan is not replaced by an upgrade');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'no_end_date'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000016'), 'upgrade over an open-ended plan is recorded as paid, for review');

-- A hand-set plan with an end date gives no credit, even with paid Pro periods still on record.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u4', 'pro', 'active', 'manual', now() + interval '20 days');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u4', 'pro', 'month', 999, 999, 'paid', now(), now() - interval '10 days', now() + interval '20 days');
select pg_temp.expect((public.billing_quote(:'u4', 'ultra', 'month') ->> 'credit_cents')::int = 0
  and (public.billing_quote(:'u4', 'ultra', 'month') ->> 'bonus_cents')::int = 0, 'manual subscription: no credit');

-- Credit is the unused share of the period: half used, half back.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u5', 'pro', 'active', 'cutluy', now() + interval '15 days');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u5', 'pro', 'month', 1000, 1000, 'paid', now(), now() - interval '15 days', now() + interval '15 days');
select pg_temp.expect((public.billing_quote(:'u5', 'ultra', 'month') ->> 'credit_cents')::int between 495 and 505, 'credit is prorated');

-- A discounted QR paid after the old plan lapsed: the credit is stale.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u6', 'pro', 'active', 'cutluy', now() - interval '1 day');
insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000010', :'u6', 'ultra', 'month', 19999, 500, 'pro', 19499, 'c10');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000010') is null, 'credit from a lapsed plan is not applied');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u6') = 'pro', 'stale credit does not switch the plan');
select pg_temp.expect((select status = 'paid' and paid_at is not null and applied_at is not null and period_start is null and period_end is null
    and review_reason = 'stale_credit'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000010'), 'stale credit payment is recorded as paid, for review');

-- A cutluy payment over a hand-set plan takes it over.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end, updated_by)
values (:'u7', 'pro', 'active', 'manual', now() + interval '5 days', :'admin');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000011', :'u7', 'pro', 'month', 999, 999, 'c11');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000011');
select pg_temp.expect((select updated_by is null and provider = 'cutluy' from public.subscriptions where user_id = :'u7'), 'payment resets updated_by and provider');

-- Set to Basic by hand while Pro periods run, then Pro bought again: the old periods end.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000012', :'u8', 'pro', 'month', 999, 999, 'c12'),
       ('aaaaaaaa-0000-0000-0000-000000000013', :'u8', 'pro', 'year', 9999, 9999, 'c13'),
       ('aaaaaaaa-0000-0000-0000-000000000014', :'u8', 'pro', 'month', 999, 999, 'c14');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000012');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000013');
update public.subscriptions set plan_key = 'basic' where user_id = :'u8';
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000014');
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(ended_at, now()) and ended_by = 'aaaaaaaa-0000-0000-0000-000000000014')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000012', 'aaaaaaaa-0000-0000-0000-000000000013')), 'buying again from basic ends the old periods');
select pg_temp.expect((select pg_temp.near(period_end, now() + interval '1 month') from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000012')
  and (select pg_temp.near(period_end, now() + interval '1 month' + interval '1 year') from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000013'),
  'ended periods keep their bought end');
select pg_temp.expect((select pg_temp.near(period_end, now() + interval '1 month') and bonus_seconds = 0
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000014'), 'the new period runs one month');
select pg_temp.expect(pg_temp.near((select period_end from public.payments where user_id = :'u5'), now() + interval '15 days')
  and (select ended_at is null from public.payments where user_id = :'u5'), 'other users keep their periods');

-- Upgrade quoted, then a Pro renewal paid, then the Ultra paid: the renewal's value becomes extra Ultra time.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000020', :'u9', 'pro', 'month', 999, 999, 'c20');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000020');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000022', :'u9', 'ultra', 'month', 'c22');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000021', :'u9', 'pro', 'month', 999, 999, 'c21');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000021');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000022');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u9'),
  now() + interval '1 month' + make_interval(secs => (pg_temp.month_secs() * 999 / 19999)::float8), 300),
  'a renewal paid after the quote becomes extra ultra time');
select pg_temp.expect((select bonus_seconds between floor(pg_temp.month_secs() * 998 / 19999) and floor(pg_temp.month_secs() * 999 / 19999)
    and period_end = (select current_period_end from public.subscriptions where user_id = :'u9')
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000022'), 'the bonus is recorded on the payment');
select pg_temp.expect((select count(*) = 2 and bool_and(ended_by = 'aaaaaaaa-0000-0000-0000-000000000022')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000020', 'aaaaaaaa-0000-0000-0000-000000000021')), 'the upgrade ends both pro periods');

-- Pro years stacked beyond the cap, then Ultra monthly: the value over the cap is extra time, nothing lost.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
select ('aaaaaaaa-0000-0000-0000-00000000003' || n)::uuid, :'u10', 'pro', 'year', 9999, 9999, 'c3' || n from generate_series(0, 2) n;
select public.apply_payment(('aaaaaaaa-0000-0000-0000-00000000003' || n)::uuid) from generate_series(0, 2) n;
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u10'), now() + interval '3 years'), 'three pro years stacked');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000039', :'u10', 'ultra', 'month', 'c39') as q10 \gset
select pg_temp.expect((:'q10'::jsonb ->> 'credit_cents')::int = 19899 and (:'q10'::jsonb ->> 'amount_cents')::int = 100
  and (:'q10'::jsonb ->> 'bonus_cents')::int between 10090 and 10098, 'over the cap: credit capped, the rest quoted as bonus');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000039');
select pg_temp.expect((select abs(p.credit_cents + p.bonus_seconds::numeric * p.price_cents / pg_temp.month_secs() - 29997) <= 3
    and pg_temp.near(p.period_end, now() + interval '1 month' + make_interval(secs => p.bonus_seconds))
    and p.bonus_seconds > 0
  from public.payments p where p.id = 'aaaaaaaa-0000-0000-0000-000000000039'), 'stacked pro years beyond the cap become ultra time');

-- Plans under $1: the whole price is charged, credit is never negative.
select pg_temp.expect(public.billing_quote(:'u12', 'mini', 'month') = '{"ok": true, "price_cents": 50, "credit_cents": 0, "amount_cents": 50, "bonus_cents": 0, "current_plan": "basic"}'::jsonb, 'under $1: whole price, no negative credit');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000040', :'u12', 'pro', 'month', 999, 999, 'c40');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000040');
select pg_temp.expect((public.billing_quote(:'u12', 'mini', 'month') ->> 'credit_cents')::int = 0
  and (public.billing_quote(:'u12', 'mini', 'month') ->> 'amount_cents')::int = 50
  and (public.billing_quote(:'u12', 'mini', 'month') ->> 'bonus_cents')::int between 990 and 999, 'under $1 upgrade: no negative credit');

-- Bonus time beyond 68 years (over 2^31 seconds) is stored, not an overflow.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u13', 'pro', 'active', 'cutluy', now() + interval '1 year');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u13', 'pro', 'year', 5000000, 5000000, 'paid', now(), now(), now() + interval '1 year');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000041', :'u13', 'mini', 'month', 'c41');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000041');
select pg_temp.expect((select bonus_seconds > 2147483647 and period_end > now() + interval '1000 years'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000041'), 'huge bonus time is stored');
select pg_temp.expect((select format_type(atttypid, atttypmod) = 'bigint' from pg_attribute
  where attrelid = 'public.payments'::regclass and attname = 'bonus_seconds'), 'bonus_seconds is bigint');

-- Money rules the table itself refuses to break.
do $$
declare u uuid := '00000000-0000-0000-0000-000000000011';
begin
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, amount_cents) values (u, 'pro', 'month', 999, 0, 500);
    raise exception 'FAIL: amount other than price - credit stored';
  exception when check_violation then raise notice 'ok: amount must be price - credit'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'ultra', 'month', 19999, 500, null, 19499);
    raise exception 'FAIL: credit without credit_from_plan stored';
  exception when check_violation then raise notice 'ok: credit needs credit_from_plan'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'ultra', 'month', 19999, 0, 'pro', 19999);
    raise exception 'FAIL: credit_from_plan without credit stored';
  exception when check_violation then raise notice 'ok: credit_from_plan needs credit'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'pro', 'month', 999, 950, 'basic', 49);
    raise exception 'FAIL: amount under $1 stored';
  exception when check_violation then raise notice 'ok: amount at least $1 (or the price)'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, currency) values (u, 'pro', 'month', 999, 999, 'KHR');
    raise exception 'FAIL: non-USD payment stored';
  exception when check_violation then raise notice 'ok: USD only'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, review_reason) values (u, 'pro', 'month', 999, 999, 'oops');
    raise exception 'FAIL: unknown review_reason stored';
  exception when check_violation then raise notice 'ok: review_reason is one of the known ones'; end;
end $$;
-- The Edge Function's reasons are accepted.
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, review_reason)
values (:'u11', 'pro', 'month', 999, 999, 'paid', 'mismatch'), (:'u11', 'pro', 'month', 999, 999, 'paid', 'gave_up');
select pg_temp.expect((select count(*) = 2 from public.payments where user_id = :'u11' and review_reason in ('mismatch', 'gave_up')), 'mismatch and gave_up are review reasons');

-- Paid is final.
do $$ begin
  begin update public.payments set status = 'failed' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'FAIL: a paid payment changed status';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok: a paid payment stays paid';
  end;
end $$;
update public.payments set status = 'paid' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.expect(true, 'paid -> paid is allowed');

-- apply_payment locks the subscription row before it reads the current plan.
select pg_temp.expect((select strpos(d, 'pg_advisory_xact_lock') > 0
    and strpos(d, 'pg_advisory_xact_lock') < strpos(d, 'from public.subscriptions where user_id = v_pay.user_id for update')
    and strpos(d, 'from public.subscriptions where user_id = v_pay.user_id for update') < strpos(d, 'v_key := public.user_plan_key')
  from pg_get_functiondef('public.apply_payment(uuid)'::regprocedure) d), 'subscription locked before the plan is read');

-- Unknown payment.
do $$ begin
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-0000000000ff'); raise exception 'FAIL: unknown payment applied';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: unknown payment refused'; end;
end $$;

-- The sweep's event queue: due rows oldest first, leased so a second claim skips them; attempts untouched.
insert into public.payment_events (cutluy_id, event, next_attempt_at, processed_at, attempts) values
  ('e1', 'payment.completed', now() - interval '10 minutes', null, 2),
  ('e2', 'payment.completed', now() - interval '5 minutes', null, 0),
  ('e3', 'payment.completed', now() - interval '20 minutes', now(), 1),
  ('e4', 'payment.completed', now() + interval '1 hour', null, 0);
select pg_temp.expect((select array_agg(cutluy_id) = '{e1}' from public.claim_payment_events(1, 120)), 'claim takes the oldest due event first');
select pg_temp.expect((select array_agg(cutluy_id) = '{e2}' from public.claim_payment_events(10, 120)), 'a claimed event is not claimed again; processed and future ones never');
select pg_temp.expect((select count(*) = 0 from public.claim_payment_events(10, 120)), 'nothing left to claim');
select pg_temp.expect((select bool_and(pg_temp.near(next_attempt_at, now() + interval '120 seconds', 5)) and sum(attempts) = 2
  from public.payment_events where cutluy_id in ('e1', 'e2')), 'claim leases for p_lease_seconds and leaves attempts alone');
insert into public.payment_events (cutluy_id, event, next_attempt_at) values ('e5', 'payment.completed', now() - interval '1 minute');
select pg_temp.expect((select array_agg(cutluy_id) = '{e5}' from public.claim_payment_events(10, 0))
  and (select count(*) = 0 from public.claim_payment_events(10, 0)), 'a lease of 0 still leases (at least 1 second)');
select pg_temp.expect((select pg_temp.near(next_attempt_at, now() + interval '1 hour') from public.payment_events where cutluy_id = 'e4')
  and (select next_attempt_at < now() - interval '19 minutes' from public.payment_events where cutluy_id = 'e3'), 'unclaimed events are untouched');

-- The sweep's payment queue: open QRs 2 minutes to 24 hours old, expired/failed under an hour, least recently checked first.
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, cutluy_id, status, created_at, updated_at, applied_at, review_reason) values
  (:'u11', 'pro', 'month', 999, 999, 'o1',  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o2',  'scanned', now() - interval '1 hour', now() - interval '5 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o3',  'pending', now() - interval '1 minute', now() - interval '1 minute', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o4',  'pending', now() - interval '25 hours', now() - interval '25 hours', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o5',  'expired', now() - interval '30 minutes', now() - interval '30 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o6',  'expired', now() - interval '2 hours', now() - interval '2 hours', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o7',  'failed', now() - interval '20 minutes', now() - interval '20 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o8',  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, 'mismatch'),
  (:'u11', 'pro', 'month', 999, 999, 'o9',  'pending', now() - interval '10 minutes', now() - interval '10 seconds', null, null),
  (:'u11', 'pro', 'month', 999, 999, null,  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o11', 'pending', now() - interval '10 minutes', now() - interval '10 minutes', now(), null),
  (:'u11', 'pro', 'month', 999, 999, 'o12', 'paid', now() - interval '10 minutes', now() - interval '10 minutes', null, null);
select pg_temp.expect((select array_agg(cutluy_id) = '{o5}' from public.claim_open_payments(1, 60)), 'claim takes the least recently checked payment first');
select pg_temp.expect((select array_agg(cutluy_id order by cutluy_id) = '{o1,o2,o7}' from public.claim_open_payments(100, 60)),
  'open 2m-24h, expired/failed under 1h; not too new, too old, under review, recently checked, without a CutLuy id, applied or paid');
select pg_temp.expect((select count(*) = 0 from public.claim_open_payments(100, 60)), 'a claimed payment waits p_min_gap_seconds');
select pg_temp.expect((select count(*) = 4 and bool_and(pg_temp.near(updated_at, now(), 5))
  from public.payments where cutluy_id in ('o1', 'o2', 'o5', 'o7')), 'claim marks updated_at');
select pg_temp.expect((select count(*) = 8 and bool_and(updated_at < now() - interval '5 seconds')
  from public.payments where user_id = :'u11' and created_at < now() - interval '30 seconds'
   and cutluy_id is distinct from 'o1' and cutluy_id is distinct from 'o2'
   and cutluy_id is distinct from 'o5' and cutluy_id is distinct from 'o7'), 'unclaimed payments are untouched');
-- A gap of 0 still waits at least 1 second: the four just claimed stay out; o9 (checked 10 seconds ago) comes in.
select pg_temp.expect((select array_agg(cutluy_id) = '{o9}' from public.claim_open_payments(100, 0)), 'a gap of 0 still waits (at least 1 second)');

select pg_temp.expect((select indexdef like '%(updated_at) WHERE ((applied_at IS NULL) AND (review_reason IS NULL) AND (cutluy_id IS NOT NULL))'
  from pg_indexes where schemaname = 'public' and indexname = 'payments_open_claim_idx'), 'partial index for the payment queue');

-- A payment the Edge Function flagged (gave_up / mismatch) is never applied afterwards.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id, status, review_reason)
values ('aaaaaaaa-0000-0000-0000-000000000050', :'u11', 'pro', 'month', 999, 999, 'c50', 'scanned', 'gave_up');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000050') is null, 'flagged payment: apply returns null');
select pg_temp.expect((select status = 'scanned' and applied_at is null and paid_at is null and period_start is null and period_end is null
    and review_reason = 'gave_up'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000050'), 'flagged payment is left as it is');
select pg_temp.expect(not exists (select 1 from public.subscriptions where user_id = :'u11'), 'flagged payment does not touch subscriptions');

-- Events: one row per (payment, event).
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}');
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}') on conflict (cutluy_id, event) do nothing;
select pg_temp.expect((select count(*) from public.payment_events where cutluy_id = 'c1') = 1, 'duplicate event stored once');

reset role;

-- ── A signed-in user ───────────────────────────────────────────────────────
set role authenticated;
select set_config('request.jwt.claim.sub', :'u2', false);
select pg_temp.expect((select count(*) from public.payments) = 2, 'user sees only their own payments');
select pg_temp.expect((select count(*) = 1 from public.payments
  where id = 'aaaaaaaa-0000-0000-0000-000000000005' and plan_key = 'pro' and interval = 'year' and price_cents = 30000
    and credit_cents = 0 and amount_cents = 30000 and status = 'paid' and period_end is not null and review_reason is null
    and created_at is not null), 'user reads the web app columns of their own payment');
select pg_temp.expect((select count(*) = 0 from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'user cannot see another user''s payment');
do $$ begin
  begin perform cutluy_id from public.payments; raise exception 'FAIL: user read cutluy_id';
  exception when insufficient_privilege then raise notice 'ok: user cannot read cutluy_id'; end;
  begin perform qr_string from public.payments; raise exception 'FAIL: user read qr_string';
  exception when insufficient_privilege then raise notice 'ok: user cannot read qr_string'; end;
  begin perform user_id from public.payments; raise exception 'FAIL: user read user_id';
  exception when insufficient_privilege then raise notice 'ok: user cannot read user_id'; end;
  begin perform * from public.payments; raise exception 'FAIL: user read every column';
  exception when insufficient_privilege then raise notice 'ok: user cannot select *'; end;
end $$;
do $$ begin
  begin perform public.billing_quote('00000000-0000-0000-0000-000000000002', 'pro', 'month'); raise exception 'FAIL: user called billing_quote';
  exception when insufficient_privilege then raise notice 'ok: billing_quote not callable'; end;
  begin perform public._billing_unused_cents('00000000-0000-0000-0000-000000000002', 'pro'); raise exception 'FAIL: user called _billing_unused_cents';
  exception when insufficient_privilege then raise notice 'ok: _billing_unused_cents not callable'; end;
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006'); raise exception 'FAIL: user called apply_payment';
  exception when insufficient_privilege then raise notice 'ok: apply_payment not callable'; end;
  begin perform public.claim_payment_events(10, 120); raise exception 'FAIL: user called claim_payment_events';
  exception when insufficient_privilege then raise notice 'ok: claim_payment_events not callable'; end;
  begin perform public.claim_open_payments(10, 60); raise exception 'FAIL: user called claim_open_payments';
  exception when insufficient_privilege then raise notice 'ok: claim_open_payments not callable'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents) values ('00000000-0000-0000-0000-000000000002', 'ultra', 'year', 1, 1); raise exception 'FAIL: user inserted a payment';
  exception when insufficient_privilege then raise notice 'ok: user cannot write payments'; end;
  begin update public.payments set qr_string = 'x' where user_id = '00000000-0000-0000-0000-000000000002'; raise exception 'FAIL: user updated a payment';
  exception when insufficient_privilege then raise notice 'ok: user cannot update payments'; end;
  begin perform * from public.payment_events; raise exception 'FAIL: user read payment_events';
  exception when insufficient_privilege then raise notice 'ok: payment_events hidden'; end;
  -- An explicit id, so a missing sequence grant cannot be what stops the insert.
  begin insert into public.payment_events (id, cutluy_id, event) values (999999, 'forged', 'payment.completed'); raise exception 'FAIL: user inserted a payment event';
  exception when insufficient_privilege then raise notice 'ok: user cannot write payment_events'; end;
  begin perform nextval('public.payment_events_id_seq'); raise exception 'FAIL: user used the payment_events sequence';
  exception when insufficient_privilege then raise notice 'ok: user cannot use the payment_events sequence'; end;
end $$;
reset role;

-- ── A visitor who is not signed in ─────────────────────────────────────────
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin
    if exists (select 1 from public.payments) then raise exception 'FAIL: anon sees payments'; end if;
    raise notice 'ok: anon sees no payments';
  exception when insufficient_privilege then raise notice 'ok: anon sees no payments'; end;
  begin perform nextval('public.payment_events_id_seq'); raise exception 'FAIL: anon used the payment_events sequence';
  exception when insufficient_privilege then raise notice 'ok: anon cannot use the payment_events sequence'; end;
  begin perform public.claim_payment_events(10, 120); raise exception 'FAIL: anon called claim_payment_events';
  exception when insufficient_privilege then raise notice 'ok: anon cannot call claim_payment_events'; end;
  begin perform public.claim_open_payments(10, 60); raise exception 'FAIL: anon called claim_open_payments';
  exception when insufficient_privilege then raise notice 'ok: anon cannot call claim_open_payments'; end;
end $$;
reset role;

select 'payments checks passed' as result;
