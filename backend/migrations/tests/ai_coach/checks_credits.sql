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

-- C10b. The same as the signed-in role: coach_trade_days is security invoker, so it runs with the
-- caller's own privileges and RLS, as it does behind the API.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare got text;
begin
  select string_agg(day || ':' || trades || ':' || coalesce(debrief_status, '-'), ',' order by day desc) into got
    from public.coach_trade_days('a1000000-0000-0000-0000-000000000001', '2026-12-10 10:00+00');
  assert got = '2026-12-10:1:-,2026-12-09:1:running,2026-12-08:2:running,2026-12-04:1:-', got;
  assert (public.coach_credits('2026-12-10 10:30+00')->>'left')::int = 0;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
  assert not exists (select 1 from public.coach_trade_days('a1000000-0000-0000-0000-000000000001', '2026-12-10 10:00+00')), 'another user''s days';
  raise notice 'ok C10b: trade days as the authenticated role';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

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
  assert exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'coach_credit_uses_debrief_idx'), 'index for the debrief_id foreign key';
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

-- C13. Without a signed-in user the counter refuses (it must never answer for a guessed user).
do $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.coach_credits('2026-12-10 10:00+00');
    assert false, 'coach_credits without a user must raise';
  exception when sqlstate '42501' then
    null;
  end;
  raise notice 'ok C13: counter needs a signed-in user';
end $$;

-- C14. Tokyo: local midnight is 15:00 UTC. a3 is switched to Tokyo for this check and back to New York.
-- (12-11 is a3's trade; at 14:59 UTC on 12-12 it is still 12-12 in Tokyo.)
update public.coach_settings set timezone = 'Asia/Tokyo' where user_id = '00000000-0000-0000-0000-0000000000a3';
do $$
declare r jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
  assert (public.coach_credits('2026-12-12 14:59:59+00')->>'resets_at')::timestamptz = '2026-12-12 15:00+00', 'Tokyo reset time';
  r := public.coach_spend_analysis('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-11', '2026-12-12 14:59+00');
  assert r->>'outcome' = 'ok', r::text;
  assert (select local_day from public.coach_credit_uses where id = (r->>'credit_use_id')::uuid) = '2026-12-12', 'Tokyo local day';
  assert (public.coach_credits('2026-12-12 14:59:59+00')->>'used')::int = 1;
  assert (public.coach_credits('2026-12-12 15:00:00+00')->>'used')::int = 0, 'a new Tokyo day starts at 15:00 UTC';
  raise notice 'ok C14: Tokyo reset';
end $$;
update public.coach_settings set timezone = 'America/New_York' where user_id = '00000000-0000-0000-0000-0000000000a3';

-- C15. A failed write: the row goes back to pending with an error and a retry time, the credit is refunded.
-- Pressing again inside the back-off is refused as busy (the worker retries it by itself); after it, it works.
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  acc1 uuid := 'a1000000-0000-0000-0000-000000000001';
  t0 timestamptz := '2026-12-05 10:00+00';
  r jsonb;
begin
  r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0);
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 2, r::text;
  update public.coach_debriefs
     set status = 'pending', error = 'ai_unavailable', claimed_at = null, next_attempt_at = t0 + interval '5 minutes'
   where id = (r->'debrief'->>'id')::uuid;
  assert public.coach_refund_credit((r->>'credit_use_id')::uuid);

  r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0 + interval '1 minute');
  assert r->>'outcome' = 'busy' and (r->>'left')::int = 3, r::text;
  r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0 + interval '4 minutes 59 seconds');
  assert r->>'outcome' = 'busy', r::text;
  assert (select count(*) from public.coach_credit_uses where local_day = '2026-12-05') = 1, 'busy spent a credit';
  assert (select status from public.coach_debriefs where period_start = '2026-12-04') = 'pending', 'busy touched the row';

  r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0 + interval '5 minutes');
  assert r->>'outcome' = 'ok' and (r->>'left')::int = 2, r::text;
  raise notice 'ok C15: no free retry inside the back-off';
end $$;

-- C16. Hard cap: refunded presses count too. Six presses (each one failed and refunded) use up the day;
-- the seventh is refused although no credit is spent.
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  acc1 uuid := 'a1000000-0000-0000-0000-000000000001';
  t0 timestamptz := '2026-12-06 10:00+00';
  r jsonb;
begin
  for i in 1..6 loop
    r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0 + i * interval '1 minute');
    assert r->>'outcome' = 'ok' and (r->>'left')::int = 2, 'press ' || i || ': ' || r::text;
    update public.coach_debriefs set status = 'failed', error = 'invalid_reply', claimed_at = null
     where id = (r->'debrief'->>'id')::uuid;
    assert public.coach_refund_credit((r->>'credit_use_id')::uuid);
  end loop;
  r := public.coach_spend_analysis(a1, acc1, '2026-12-04', t0 + interval '7 minutes');
  assert r->>'outcome' = 'no_credits' and (r->>'left')::int = 3, r::text;
  assert (select count(*) from public.coach_credit_uses where local_day = '2026-12-06') = 6, 'the 7th press logged a row';
  assert (select status from public.coach_debriefs where period_start = '2026-12-04') = 'failed', 'the 7th press touched the row';
  perform set_config('request.jwt.claim.sub', a1::text, true);
  assert (public.coach_credits(t0 + interval '8 minutes')->>'left')::int = 3, 'the counter still shows 3 left';
  raise notice 'ok C16: hard cap on presses';
end $$;

-- C17. The stale sweep leaves an analyzed daily debrief alone until its day is due (06:00 local on D+1
-- and the UTC day over), then flags it when the trade count changed. Weekly rows keep their old rule
-- (checks.sql, checks_timing.sql).
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  acc1 uuid := 'a1000000-0000-0000-0000-000000000001';
  a3 uuid := '00000000-0000-0000-0000-0000000000a3';
  acc3 uuid := 'a3000000-0000-0000-0000-000000000003';
  r jsonb;
  id1 uuid;
  id3 uuid;
begin
  -- Phnom Penh (UTC+7): analyzed on 12-02 in the evening, a second trade arrives afterwards.
  insert into public.trades (user_id, account_id, date, result) values (a1, acc1, '2026-12-02', 'win');
  r := public.coach_spend_analysis(a1, acc1, '2026-12-02', '2026-12-02 10:00+00');
  assert r->>'outcome' = 'ok', r::text;
  id1 := (r->'debrief'->>'id')::uuid;
  -- error: a rewrite that failed and fell back to its old text leaves it set on a ready row.
  update public.coach_debriefs set status = 'ready', content = '{"headline":"mid-day"}', trade_count = 1, claimed_at = null, error = 'invalid_reply' where id = id1;
  insert into public.trades (user_id, account_id, date, result) values (a1, acc1, '2026-12-02', 'loss');

  perform public.enqueue_coach_debriefs('2026-12-02 12:00+00');
  assert (select status from public.coach_debriefs where id = id1) = 'ready', 'flagged on the day itself';
  -- 06:59 on 12-03 in Phnom Penh, but the UTC day 12-02 is not over yet.
  perform public.enqueue_coach_debriefs('2026-12-02 23:59:59+00');
  assert (select status from public.coach_debriefs where id = id1) = 'ready', 'flagged before the UTC day ended';
  perform public.enqueue_coach_debriefs('2026-12-03 00:00+00');
  assert (select status from public.coach_debriefs where id = id1) = 'stale', 'not flagged once the day is due';
  assert (select error from public.coach_debriefs where id = id1) is null, 'a stale row kept its old error';

  -- New York (UTC-5): UTC day over at 19:00 local, but 06:00 on D+1 is 11:00 UTC.
  insert into public.trades (user_id, account_id, date, result) values (a3, acc3, '2026-12-02', 'win');
  r := public.coach_spend_analysis(a3, acc3, '2026-12-02', '2026-12-02 20:00+00');
  assert r->>'outcome' = 'ok', r::text;
  id3 := (r->'debrief'->>'id')::uuid;
  update public.coach_debriefs set status = 'ready', content = '{"headline":"mid-day"}', trade_count = 1, claimed_at = null where id = id3;
  insert into public.trades (user_id, account_id, date, result) values (a3, acc3, '2026-12-02', 'loss');

  perform public.enqueue_coach_debriefs('2026-12-03 10:59+00');
  assert (select status from public.coach_debriefs where id = id3) = 'ready', 'flagged before 06:00 New York time';
  perform public.enqueue_coach_debriefs('2026-12-03 11:00+00');
  assert (select status from public.coach_debriefs where id = id3) = 'stale', 'not flagged at 06:00 New York time';
  raise notice 'ok C17: stale sweep waits for the day to be due';
end $$;
