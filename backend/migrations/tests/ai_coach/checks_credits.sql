-- Checks for 2026-12-12_coach_credits.sql. Runs after checks.sql and checks_timing.sql.
delete from public.coach_credit_uses;
delete from public.coach_debriefs;
update public.coach_settings set enabled = true, timezone = 'Asia/Phnom_Penh' where user_id = '00000000-0000-0000-0000-0000000000a1';
update public.coach_settings set enabled = false where user_id = '00000000-0000-0000-0000-0000000000a2';
update public.coach_settings set enabled = true, timezone = 'America/New_York' where user_id = '00000000-0000-0000-0000-0000000000a3';

-- C1. The counter: 3 left, resets at the next local midnight.
do $$
declare c jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  c := public.coach_credits('2026-12-10 10:00+00');
  assert (c->>'limit')::int = 3 and (c->>'used')::int = 0 and (c->>'left')::int = 3, c::text;
  assert (c->>'resets_at')::timestamptz = '2026-12-10 17:00+00', c::text;
  raise notice 'ok C1: counter';
end $$;

-- C2. Refusals spend nothing: other user's account, coach off, bad days.
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  acc1 uuid := 'a1000000-0000-0000-0000-000000000001';
  now_ timestamptz := '2026-12-10 10:00+00';
begin
  assert public.coach_spend_analysis(a1, 'a2000000-0000-0000-0000-000000000002', '2026-12-09', now_)->>'outcome' = 'not_found';
  assert public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000002', '2026-12-09', now_)->>'outcome' = 'coach_off';
  assert public.coach_spend_analysis(a1, acc1, '2026-12-07', now_)->>'outcome' = 'bad_day', 'a day without trades';
  assert public.coach_spend_analysis(a1, acc1, '2026-12-12', now_)->>'outcome' = 'bad_day', 'a future day';
  assert public.coach_spend_analysis(a1, acc1, null, now_)->>'outcome' = 'bad_day', 'no day';
  insert into public.trades (user_id, account_id, date, result) values (a1, acc1, '2026-09-11', 'win');
  assert public.coach_spend_analysis(a1, acc1, '2026-09-11', now_)->>'outcome' = 'bad_day', '90 days back is too old';
  -- A day after both the local and the UTC today (12-10 has a trade, so only the date rule refuses it).
  assert (public.coach_spend_analysis(a1, acc1, '2026-12-10', now_ - interval '1 day'))->>'outcome' = 'bad_day', 'after the local today';
  assert not exists (select 1 from public.coach_credit_uses), 'a refusal spent a credit';
  assert not exists (select 1 from public.coach_debriefs), 'a refusal created a debrief';
  raise notice 'ok C2: refusals';
end $$;

-- C3. ok: the row is created and claimed for this write, a credit is logged on the local day.
do $$
declare
  r jsonb := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-08', '2026-12-10 10:00+00');
  d public.coach_debriefs;
begin
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 2, r::text;
  select * into d from public.coach_debriefs where id = (r->'debrief'->>'id')::uuid;
  assert d.kind = 'daily' and d.period_start = '2026-12-08' and d.period_end = '2026-12-08', d::text;
  assert d.status = 'running' and d.attempts = 1 and d.claimed_at = '2026-12-10 10:00+00', d::text;
  assert (r->'debrief'->>'claimed_at')::timestamptz = d.claimed_at, 'returned claimed_at must match the row (lease check)';
  assert (select local_day from public.coach_credit_uses where id = (r->>'credit_use_id')::uuid) = '2026-12-10';
  raise notice 'ok C3: spend';
end $$;

-- C4. busy: the same day while its claim is live spends nothing; after 5 minutes it can be claimed again.
do $$
declare r jsonb;
begin
  r := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-08', '2026-12-10 10:04+00');
  assert r->>'outcome' = 'busy' and (r->>'left')::int = 2, r::text;
  assert (select count(*) from public.coach_credit_uses) = 1;
  raise notice 'ok C4: busy';
end $$;

-- C5. Analyze again on a ready debrief: claimed afresh, old text, grade and regenerations kept.
do $$
declare
  r jsonb;
  d public.coach_debriefs;
begin
  update public.coach_debriefs
     set status = 'ready', content = '{"headline":"old"}', grade = 'B', regenerations = 1,
         attempts = 2, error = 'invalid_reply', claimed_at = null, updated_at = '2026-12-10 10:05+00'
   where period_start = '2026-12-08';
  r := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-08', '2026-12-10 10:10+00');
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 1, r::text;
  select * into d from public.coach_debriefs where period_start = '2026-12-08';
  assert d.status = 'running' and d.attempts = 1 and d.error is null, d::text;
  assert d.content->>'headline' = 'old' and d.grade = 'B' and d.regenerations = 1, d::text;
  assert d.updated_at = '2026-12-10 10:10+00', d::text;
  raise notice 'ok C5: analyze again';
end $$;

-- C6. The 4th spend is refused; a refund gives one back; refunds are idempotent.
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  acc1 uuid := 'a1000000-0000-0000-0000-000000000001';
  r jsonb;
  use_id uuid;
begin
  r := public.coach_spend_analysis(a1, acc1, '2026-12-09', '2026-12-10 10:20+00');
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 0, r::text;
  use_id := (r->>'credit_use_id')::uuid;
  r := public.coach_spend_analysis(a1, acc1, '2026-12-10', '2026-12-10 10:21+00');
  assert r->>'outcome' = 'no_credits' and (r->>'left')::int = 0, r::text;
  assert not exists (select 1 from public.coach_debriefs where period_start = '2026-12-10'), 'no_credits created a row';
  assert public.coach_refund_credit(use_id) = true;
  assert public.coach_refund_credit(use_id) = false, 'second refund of the same use';
  perform set_config('request.jwt.claim.sub', a1::text, true);
  assert (public.coach_credits('2026-12-10 10:22+00')->>'left')::int = 1;
  r := public.coach_spend_analysis(a1, acc1, '2026-12-10', '2026-12-10 10:23+00');
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 0, r::text;
  raise notice 'ok C6: limit and refunds';
end $$;

-- C7. Reset at local midnight: Phnom Penh at 17:00 UTC; New York at 05:00 UTC.
do $$
declare r jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  assert (public.coach_credits('2026-12-10 16:59:59+00')->>'left')::int = 0;
  assert (public.coach_credits('2026-12-10 17:00:00+00')->>'left')::int = 3;

  r := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-09', '2026-12-10 04:59+00');
  assert r->>'outcome' = 'ok', r::text;
  assert (select local_day from public.coach_credit_uses where id = (r->>'credit_use_id')::uuid) = '2026-12-09', 'NY local day';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
  assert (public.coach_credits('2026-12-10 04:59+00')->>'used')::int = 1;
  assert (public.coach_credits('2026-12-10 05:00+00')->>'used')::int = 0;
  raise notice 'ok C7: reset at local midnight';
end $$;

-- C8. A New York trader can pick a trade whose UTC date is already tomorrow (21:00 NY = 02:00 UTC next day).
do $$
declare r jsonb;
begin
  insert into public.trades (user_id, account_id, date, result)
  values ('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-11', 'win');
  r := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-11', '2026-12-11 02:00+00');
  assert r->>'outcome' = 'ok', r::text;
  raise notice 'ok C8: UTC date ahead of the local day';
end $$;

-- C9. Deleting a debrief keeps its credit row (and the count).
do $$
begin
  delete from public.coach_debriefs where period_start = '2026-12-10' and account_id = 'a1000000-0000-0000-0000-000000000001';
  assert exists (select 1 from public.coach_credit_uses where debrief_id is null and local_day = '2026-12-10');
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  assert (public.coach_credits('2026-12-10 10:30+00')->>'left')::int = 0;
  raise notice 'ok C9: deleting a debrief does not refill credits';
end $$;

-- C10. Trade days: the caller's own account only, newest first, with counts and debrief status.
do $$
declare got text;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  select string_agg(day || ':' || trades || ':' || coalesce(debrief_status, '-'), ',' order by day desc) into got
    from public.coach_trade_days('a1000000-0000-0000-0000-000000000001', '2026-12-10 10:00+00');
  assert got = '2026-12-10:1:-,2026-12-09:1:running,2026-12-08:2:running,2026-12-04:1:-', got;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
  assert not exists (select 1 from public.coach_trade_days('a1000000-0000-0000-0000-000000000001', '2026-12-10 10:00+00')), 'another user''s days';
  raise notice 'ok C10: trade days';
end $$;

-- C11. Privileges: the browser can read the counter and days, never spend, refund or write the log.
do $$
begin
  assert has_function_privilege('authenticated', 'public.coach_credits(timestamptz)', 'execute');
  assert has_function_privilege('authenticated', 'public.coach_trade_days(uuid, timestamptz)', 'execute');
  assert not has_function_privilege('authenticated', 'public.coach_spend_analysis(uuid, uuid, date, timestamptz)', 'execute');
  assert not has_function_privilege('authenticated', 'public.coach_refund_credit(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.coach_credits(timestamptz)', 'execute');
  assert not has_function_privilege('anon', 'public.coach_trade_days(uuid, timestamptz)', 'execute');
  assert has_function_privilege('service_role', 'public.coach_spend_analysis(uuid, uuid, date, timestamptz)', 'execute');
  assert not has_table_privilege('authenticated', 'public.coach_credit_uses', 'insert');
  assert not has_table_privilege('authenticated', 'public.coach_credit_uses', 'update');
  assert has_table_privilege('authenticated', 'public.coach_credit_uses', 'select');
  raise notice 'ok C11: privileges';
end $$;

-- C12. RLS: a signed-in user sees only their own credit rows.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', false);
do $$
begin
  assert (select count(*) from public.coach_credit_uses) = 2, 'a3 must see exactly its own 2 rows';
  raise notice 'ok C12: RLS';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
