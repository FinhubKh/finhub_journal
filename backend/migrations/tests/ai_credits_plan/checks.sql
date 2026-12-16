-- Per-plan credit limits. Users a1/a3 are Basic; a1 is upgraded below. Runs after checks_credits.sql.
\set a1 '00000000-0000-0000-0000-0000000000a1'
\set adm '00000000-0000-0000-0000-0000000000ad'
create function pg_temp.assert_eq(got text, want text, what text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL: % (got %, want %)', what, got, want; end if;
  raise notice 'ok: %', what;
end $$;
delete from public.coach_credit_uses;
delete from public.coach_debriefs;
update public.coach_settings set enabled = true, timezone = 'Asia/Phnom_Penh' where user_id = :'a1';
select set_config('request.jwt.claim.sub', :'a1', false);

select pg_temp.assert_eq(c->>'limit', '3', 'basic limit 3') from (select public.coach_credits('2026-12-10 10:00+00') c) x;
insert into public.subscriptions (user_id, plan_key) values (:'a1', 'pro');
select pg_temp.assert_eq(c->>'limit', '20', 'pro limit 20') from (select public.coach_credits('2026-12-10 10:00+00') c) x;
select pg_temp.assert_eq(c->>'left', '20', 'pro left 20') from (select public.coach_credits('2026-12-10 10:00+00') c) x;
update public.subscriptions set plan_key = 'ultra' where user_id = :'a1';
select pg_temp.assert_eq(c->>'limit', '60', 'ultra limit 60') from (select public.coach_credits('2026-12-10 10:00+00') c) x;
update public.subscriptions set plan_key = 'pro', current_period_end = now() - interval '1 day' where user_id = :'a1';
select pg_temp.assert_eq(c->>'limit', '3', 'expired pro falls back to 3') from (select public.coach_credits('2026-12-10 10:00+00') c) x;
delete from public.subscriptions where user_id = :'a1';

-- Admin counts as Ultra.
select set_config('request.jwt.claim.sub', :'adm', false);
select pg_temp.assert_eq(c->>'limit', '60', 'admin limit 60') from (select public.coach_credits('2026-12-10 10:00+00') c) x;

-- Spending stops at the plan's limit: a Pro user with 20 uses today has none left; 19 uses leaves one.
select set_config('request.jwt.claim.sub', '', false);
insert into public.subscriptions (user_id, plan_key) values (:'a1', 'pro');
insert into public.coach_credit_uses (user_id, local_day) select :'a1', '2026-12-10'::date from generate_series(1, 3);
select pg_temp.assert_eq(public.coach_spend_analysis(:'a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-09', '2026-12-10 10:00+00')->>'outcome',
                 'ok', 'pro can spend a 4th credit');
delete from public.coach_credit_uses;
delete from public.coach_debriefs;
insert into public.coach_credit_uses (user_id, local_day) select :'a1', '2026-12-10'::date from generate_series(1, 20);
select pg_temp.assert_eq(public.coach_spend_analysis(:'a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-09', '2026-12-10 10:00+00')->>'outcome',
                 'no_credits', 'pro stops at 20');
\echo CREDITS-PER-PLAN CHECKS PASSED
