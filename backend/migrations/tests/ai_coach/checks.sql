-- AI Coach migration checks. Times are pinned with enqueue_coach_debriefs(p_now).
insert into public.coach_settings (user_id, enabled, timezone) values
  ('00000000-0000-0000-0000-0000000000a1', true, 'Asia/Phnom_Penh'),
  ('00000000-0000-0000-0000-0000000000a2', false, 'Asia/Phnom_Penh'),
  ('00000000-0000-0000-0000-0000000000a3', true, 'America/New_York')
on conflict (user_id) do nothing;

-- 1. Daily cut-off 06:00 local on D+1, weekly after Saturday 08:00, disabled users skipped.
--    2026-12-10 22:30 UTC = Fri 11 Dec 05:30 in Phnom Penh, Thu 10 Dec 17:30 in New York.
do $$
declare
  n int := public.enqueue_coach_debriefs('2026-12-10 22:30:00+00');
  got text;
begin
  select string_agg(kind || ':' || period_start || ':' || left(account_id::text, 2), ',' order by kind, period_start, account_id)
    into got from public.coach_debriefs;
  assert n = 4, format('queued %s, expected 4', n);
  assert got = 'daily:2026-12-08:a1,daily:2026-12-09:a1,daily:2026-12-09:a3,weekly:2026-11-30:a1', got;
  assert (select period_end from public.coach_debriefs where kind = 'weekly') = '2026-12-04';
  assert (select bool_and(status = 'pending' and attempts = 0) from public.coach_debriefs);
  raise notice 'ok 1: enqueue timing';
end $$;

-- 2. Running it again queues nothing.
do $$
begin
  assert public.enqueue_coach_debriefs('2026-12-10 22:30:00+00') = 0;
  raise notice 'ok 2: no duplicates';
end $$;

-- 3. At 06:30 Phnom Penh, 10 Dec becomes due for a1.
do $$
begin
  assert public.enqueue_coach_debriefs('2026-12-10 23:30:00+00') = 1;
  assert exists (select 1 from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10');
  raise notice 'ok 3: 06:00 cut-off';
end $$;

-- 4. Claims: different rows, running, attempt counted.
do $$
declare
  r1 public.coach_debriefs;
  r2 public.coach_debriefs;
begin
  update public.coach_debriefs set next_attempt_at = now() - interval '1 minute';
  select * into r1 from public.claim_coach_debriefs(1);
  select * into r2 from public.claim_coach_debriefs(1);
  assert r1.id <> r2.id, 'same row claimed twice';
  assert r1.status = 'running' and r1.attempts = 1 and r1.claimed_at is not null, r1::text;
  assert (select count(*) from public.coach_debriefs where status = 'running') = 2;
  raise notice 'ok 4: claim';
end $$;

-- 5. Only rows stuck in running for over 5 minutes are reclaimed; future backoff is respected.
do $$
declare
  stuck uuid;
  got uuid[];
begin
  update public.coach_debriefs set status = 'pending', attempts = 0, claimed_at = null, next_attempt_at = now() + interval '1 hour';
  update public.coach_debriefs set status = 'running', claimed_at = now() - interval '10 minutes'
   where kind = 'daily' and period_start = '2026-12-08' returning id into stuck;
  update public.coach_debriefs set status = 'running', claimed_at = now() - interval '1 minute'
   where kind = 'daily' and period_start = '2026-12-09' and account_id = 'a1000000-0000-0000-0000-000000000001';
  select array_agg(id) into got from public.claim_coach_debriefs(5);
  assert got = array[stuck], format('claimed %s', got);
  raise notice 'ok 5: reclaim stuck rows only';
end $$;

-- 6. Stale: a ready row whose trade count changed is flagged (attempts reset); the regeneration cap holds.
do $$
declare
  n int;
begin
  update public.coach_debriefs set status = 'ready', trade_count = 1, regenerations = 0, attempts = 3
   where kind = 'daily' and period_start = '2026-12-08';                       -- real count 2
  update public.coach_debriefs set status = 'ready', trade_count = 5, regenerations = 2
   where kind = 'daily' and period_start = '2026-12-09' and account_id = 'a1000000-0000-0000-0000-000000000001'; -- capped
  update public.coach_debriefs set status = 'ready', trade_count = 1, regenerations = 0
   where kind = 'daily' and period_start = '2026-12-10';                       -- unchanged
  n := public.enqueue_coach_debriefs('2026-12-10 23:30:00+00');
  assert n = 1, format('expected 1 stale flag, got %s', n);
  assert (select status = 'stale' and attempts = 0 from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-08');
  assert (select status from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-09' and account_id = 'a1000000-0000-0000-0000-000000000001') = 'ready';
  assert (select status from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10') = 'ready';
  raise notice 'ok 6: stale + cap';
end $$;

-- 7. claim_coach_debrief: owner only; a failed row can be retried a minute after its last update.
do $$
declare
  stale_id uuid := (select id from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-08');
  ny_id uuid := (select id from public.coach_debriefs where account_id = 'a3000000-0000-0000-0000-000000000003');
begin
  update public.coach_debriefs set next_attempt_at = now() - interval '1 second' where id = stale_id;
  assert not exists (select 1 from public.claim_coach_debrief(stale_id, '00000000-0000-0000-0000-0000000000a2'));
  assert (select count(*) from public.claim_coach_debrief(stale_id, '00000000-0000-0000-0000-0000000000a1')) = 1;
  update public.coach_debriefs set status = 'failed', attempts = 3, updated_at = now() where id = ny_id;
  assert not exists (select 1 from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3'));
  update public.coach_debriefs set updated_at = now() - interval '2 minutes' where id = ny_id;
  assert (select attempts from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3')) = 4;
  raise notice 'ok 7: claim one';
end $$;

-- 7b. A row stuck in running after its last attempt is not reclaimed; enqueue finishes it.
do $$
declare
  ny_id uuid := (select id from public.coach_debriefs where account_id = 'a3000000-0000-0000-0000-000000000003');
begin
  update public.coach_debriefs set status = 'running', attempts = 3, claimed_at = now() - interval '10 minutes', content = null
   where id = ny_id;
  assert not exists (select 1 from public.claim_coach_debriefs(5) where id = ny_id), 'exhausted row reclaimed';
  assert not exists (select 1 from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3')), 'exhausted row reclaimed by owner';
  perform public.enqueue_coach_debriefs('2026-12-10 23:30:00+00');
  assert (select status = 'failed' and error = 'timed_out' from public.coach_debriefs where id = ny_id), 'not swept';
  raise notice 'ok 7b: exhausted running rows are swept, not reclaimed';
end $$;

-- 8. Unknown timezones are refused (they would break enqueue for everyone).
do $$
begin
  begin
    update public.coach_settings set timezone = 'Mars/Base' where user_id = '00000000-0000-0000-0000-0000000000a1';
    assert false, 'bad timezone accepted';
  exception when sqlstate '22023' then
    null;
  end;
  raise notice 'ok 8: timezone check';
end $$;

-- 9. Privileges: queue functions are service-only; users may only read debriefs.
do $$
begin
  assert not has_function_privilege('authenticated', 'public.enqueue_coach_debriefs(timestamptz)', 'execute');
  assert not has_function_privilege('anon', 'public.claim_coach_debriefs(integer)', 'execute');
  assert not has_function_privilege('authenticated', 'public.claim_coach_debrief(uuid, uuid)', 'execute');
  assert has_function_privilege('service_role', 'public.claim_coach_debriefs(integer)', 'execute');
  assert has_function_privilege('authenticated', 'public.mark_coach_debrief_seen(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.mark_coach_debrief_seen(uuid)', 'execute');
  assert has_table_privilege('authenticated', 'public.coach_debriefs', 'select');
  assert not has_table_privilege('authenticated', 'public.coach_debriefs', 'update');
  assert not has_table_privilege('anon', 'public.coach_settings', 'select');
  raise notice 'ok 9: privileges';
end $$;

-- 10. mark_coach_debrief_seen only marks the caller's own debrief.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
select public.mark_coach_debrief_seen((select id from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10'));
do $$ begin
  assert (select seen_at is null from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10'), 'other user marked it';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select public.mark_coach_debrief_seen((select id from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10'));
do $$ begin
  assert (select seen_at is not null from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10'), 'owner could not mark it';
  raise notice 'ok 10: mark seen';
end $$;

-- 11. RLS: a user sees only their own debriefs.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', false);
do $$ begin assert (select count(*) from public.coach_debriefs) = 0, 'u2 sees other users'' debriefs'; end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  assert (select count(*) from public.coach_debriefs) = 4, 'u1 should see its 4 debriefs';
  raise notice 'ok 11: RLS';
end $$;
reset role;
