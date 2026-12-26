\set u1 '00000000-0000-0000-0000-000000000001'
\set u2 '00000000-0000-0000-0000-000000000002'
\set u3 '00000000-0000-0000-0000-000000000003'
\set u4 '00000000-0000-0000-0000-000000000004'
\set u5 '00000000-0000-0000-0000-000000000005'
\set u6 '00000000-0000-0000-0000-000000000006'
\set u7 '00000000-0000-0000-0000-000000000007'
\set u8 '00000000-0000-0000-0000-000000000008'
\set admin '00000000-0000-0000-0000-0000000000ad'

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.near(a timestamptz, b timestamptz) returns boolean language sql as $$
  select abs(extract(epoch from (a - b))) < 120 $$;

-- ── The server (service role) ──────────────────────────────────────────────
set role service_role;

select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') = '{"ok": true, "price_cents": 999, "credit_cents": 0, "amount_cents": 999, "current_plan": "basic"}'::jsonb, 'basic -> pro monthly is full price');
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
select pg_temp.expect((select status = 'paid' and applied_at is not null and paid_at is not null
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
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'credit_cents')::int = 0, 'renewal gets no credit');

-- A Pro QR made before the upgrade, paid after it.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000004', :'u1', 'pro', 'month', 999, 999, 'c4');

insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000003', :'u1', 'ultra', 'month', 19999, 10997, 'pro', 9002, 'c3');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000003');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'upgrade switches to ultra');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month'), 'upgrade starts today');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'reason' = 'downgrade', 'no downgrade while ultra runs');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'current_plan' = 'ultra', 'downgrade names the current plan');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'current_period_end')::timestamptz
  = (select current_period_end from public.subscriptions where user_id = :'u1'), 'downgrade returns the current period end');

select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000004') is null, 'lower plan paid during a higher one: no period');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'lower plan does not replace ultra');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_end is null
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000004'), 'lower plan payment is recorded as paid');

-- The upgrade ended the Pro periods, so that time cannot be credited again.
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(period_end, now()) and period_end <= now() and period_start <= period_end)
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')), 'upgrade ends the pro periods');

update public.subscriptions set current_period_end = now() - interval '1 day' where user_id = :'u1';
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int = 0, 'lapsed: no credit from used-up periods');

insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000007', :'u1', 'pro', 'month', 999, 999, 'c7');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000007');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'pro', 'back on pro after the lapse');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int between 990 and 999, 'credit only from the new pro period, not the old yearly one');

-- Two discounted Ultra QRs made while on Pro: only the first one paid is applied.
insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000008', :'u1', 'ultra', 'month', 19999, 998, 'pro', 19001, 'c8'),
       ('aaaaaaaa-0000-0000-0000-000000000009', :'u1', 'ultra', 'year', 199999, 998, 'pro', 199001, 'c9');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000008');
select pg_temp.expect((select plan_key = 'ultra' and pg_temp.near(current_period_end, now() + interval '1 month')
  from public.subscriptions where user_id = :'u1'), 'first discounted QR upgrades for one month');
select current_period_end as ultra_end from public.subscriptions where user_id = :'u1' \gset
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000009') is null, 'second discounted QR is not applied');
select pg_temp.expect((select current_period_end from public.subscriptions where user_id = :'u1') = :'ultra_end'::timestamptz, 'second discounted QR does not extend');
select pg_temp.expect((select status = 'paid' and paid_at is not null and applied_at is not null and period_start is null and period_end is null
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000009'), 'second discounted QR is recorded as paid');

-- The $1 floor: credit larger than the price.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000005', :'u2', 'pro', 'year', 30000, 30000, 'c5');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000005');
select pg_temp.expect(public.billing_quote(:'u2', 'ultra', 'month') = '{"ok": true, "price_cents": 19999, "credit_cents": 19899, "amount_cents": 100, "current_plan": "pro"}'::jsonb, 'at least $1 is charged');

-- A lapsed plan: renewing starts today, not at the old end.
update public.subscriptions set current_period_end = now() - interval '3 days' where user_id = :'u2';
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000006', :'u2', 'pro', 'month', 999, 999, 'c6');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u2'), now() + interval '1 month'), 'lapsed plan restarts today');

-- A hand-set plan with no end date.
insert into public.subscriptions (user_id, plan_key, status, provider) values (:'u3', 'pro', 'active', 'manual');
select pg_temp.expect(public.billing_quote(:'u3', 'pro', 'month') ->> 'reason' = 'no_end_date', 'no end date: nothing to renew');
select pg_temp.expect((public.billing_quote(:'u3', 'ultra', 'month') ->> 'credit_cents')::int = 0, 'hand-set plan gives no credit');

-- A hand-set plan with an end date gives no credit, even with paid Pro periods still on record.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u4', 'pro', 'active', 'manual', now() + interval '20 days');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u4', 'pro', 'month', 999, 999, 'paid', now(), now() - interval '10 days', now() + interval '20 days');
select pg_temp.expect((public.billing_quote(:'u4', 'ultra', 'month') ->> 'credit_cents')::int = 0, 'manual subscription: no credit');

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
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000010'), 'stale credit payment is recorded as paid');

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
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(period_end, now()) and period_end <= now() and period_start <= period_end)
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000012', 'aaaaaaaa-0000-0000-0000-000000000013')), 'buying again from basic ends the old periods');
select pg_temp.expect((select pg_temp.near(period_end, now() + interval '1 month')
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000014'), 'the new period runs one month');
select pg_temp.expect(pg_temp.near((select period_end from public.payments where user_id = :'u5'), now() + interval '15 days'), 'other users keep their periods');

-- Unknown payment.
do $$ begin
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-0000000000ff'); raise exception 'FAIL: unknown payment applied';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: unknown payment refused'; end;
end $$;

-- Events: one row per (payment, event).
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}');
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}') on conflict (cutluy_id, event) do nothing;
select pg_temp.expect((select count(*) from public.payment_events where cutluy_id = 'c1') = 1, 'duplicate event stored once');

reset role;

-- ── A signed-in user ───────────────────────────────────────────────────────
set role authenticated;
select set_config('request.jwt.claim.sub', :'u2', false);
select pg_temp.expect((select count(*) from public.payments) = 2, 'user sees only their own payments');
do $$ begin
  begin perform public.billing_quote('00000000-0000-0000-0000-000000000002', 'pro', 'month'); raise exception 'FAIL: user called billing_quote';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: billing_quote not callable'; end;
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006'); raise exception 'FAIL: user called apply_payment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: apply_payment not callable'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents) values ('00000000-0000-0000-0000-000000000002', 'ultra', 'year', 1, 1); raise exception 'FAIL: user inserted a payment';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user cannot write payments'; end;
  begin update public.payments set status = 'paid' where user_id = '00000000-0000-0000-0000-000000000002'; 
    if found then raise exception 'FAIL: user updated a payment'; end if; raise notice 'ok: user cannot update payments';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user cannot update payments'; end;
  begin perform * from public.payment_events; raise exception 'FAIL: user read payment_events';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: payment_events hidden'; end;
  -- An explicit id, so a missing sequence grant cannot be what stops the insert.
  begin insert into public.payment_events (id, cutluy_id, event) values (999999, 'forged', 'payment.completed'); raise exception 'FAIL: user inserted a payment event';
  exception when insufficient_privilege then raise notice 'ok: user cannot write payment_events'; end;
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
end $$;
reset role;

select 'payments checks passed' as result;
