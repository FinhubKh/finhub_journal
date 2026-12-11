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

-- 3. Phnom Penh is UTC+7, so the UTC day D ends at 07:00 local on D+1, an hour after the 06:00 cut-off:
--    at 06:30 (23:30 UTC) 10 Dec is not due yet; at 07:00 (00:00 UTC on 11 Dec) it is.
--    (Before the UTC-day rule, this check queued 10 Dec at 06:30.)
do $$
begin
  assert public.enqueue_coach_debriefs('2026-12-10 23:30:00+00') = 0, '10 Dec queued before the UTC day ended';
  assert not exists (select 1 from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10');
  assert public.enqueue_coach_debriefs('2026-12-10 23:59:59+00') = 0, '10 Dec queued one second before the UTC day ended';
  assert public.enqueue_coach_debriefs('2026-12-11 00:00:00+00') = 1;
  assert exists (select 1 from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-10');
  raise notice 'ok 3: 06:00 cut-off and the end of the UTC day';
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

-- 5b. The batch claim takes rows only for users whose coach is on (a user turned it off, or never
--     had it on, while rows were queued): a pending, a stale and a stuck running row of disabled u2
--     are left alone; once u2 turns the coach on, the same three are claimed.
do $$
declare
  u2 uuid := '00000000-0000-0000-0000-0000000000a2';
  a2 uuid := 'a2000000-0000-0000-0000-000000000002';
  n int;
begin
  assert not (select enabled from public.coach_settings where user_id = u2), 'u2 should start with the coach off';
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end, status, next_attempt_at, claimed_at, attempts) values
    (u2, a2, 'daily', '2026-12-09', '2026-12-09', 'pending', now() - interval '1 minute', null, 0),
    (u2, a2, 'daily', '2026-12-08', '2026-12-08', 'stale',   now() - interval '1 minute', null, 0),
    (u2, a2, 'daily', '2026-12-07', '2026-12-07', 'running', now() - interval '1 minute', now() - interval '10 minutes', 1);
  assert not exists (select 1 from public.claim_coach_debriefs(10)), 'batch claim took a row of a user whose coach is off';
  assert (select count(*) from public.coach_debriefs where account_id = a2 and status in ('pending', 'stale')) = 2
     and (select count(*) from public.coach_debriefs where account_id = a2 and status = 'running' and attempts = 1) = 1,
     'a disabled user''s rows changed';

  update public.coach_settings set enabled = true where user_id = u2;
  select count(*) into n from public.claim_coach_debriefs(10);
  assert n = 3, format('batch claim took %s of the 3 rows once the coach was on', n);

  update public.coach_settings set enabled = false where user_id = u2;
  delete from public.coach_debriefs where account_id = a2;
  raise notice 'ok 5b: batch claim skips users whose coach is off';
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

-- 7c. A user's Retry is bounded: never past 6 attempts, never for no_trades.
--     (Each update sets a different updated_at: re-sending the value a row already has would stamp now().)
do $$
declare
  ny_id uuid := (select id from public.coach_debriefs where account_id = 'a3000000-0000-0000-0000-000000000003');
begin
  update public.coach_debriefs
     set status = 'failed', attempts = 6, error = 'ai_unavailable', claimed_at = null, updated_at = now() - interval '2 minutes'
   where id = ny_id;
  assert not exists (select 1 from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3')), 'retried after 6 attempts';
  update public.coach_debriefs
     set status = 'failed', attempts = 1, error = 'no_trades', updated_at = now() - interval '3 minutes'
   where id = ny_id;
  assert not exists (select 1 from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3')), 'retried a no_trades row';
  update public.coach_debriefs
     set status = 'failed', attempts = 5, error = 'invalid_reply', updated_at = now() - interval '4 minutes'
   where id = ny_id;
  assert (select attempts from public.claim_coach_debrief(ny_id, '00000000-0000-0000-0000-0000000000a3')) = 6, 'last retry refused';
  raise notice 'ok 7c: retry bounds';
end $$;

-- 7d. updated_at comes from the database clock: an update that does not set it stamps now() (so the
--     worker's saves carry no clock of their own), and one that sets it explicitly keeps its value
--     (the queue functions and these checks rely on that).
do $$
declare
  ny_id uuid := (select id from public.coach_debriefs where account_id = 'a3000000-0000-0000-0000-000000000003');
begin
  update public.coach_debriefs set updated_at = '2020-01-01 00:00:00+00' where id = ny_id;
  assert (select updated_at from public.coach_debriefs where id = ny_id) = '2020-01-01 00:00:00+00', 'explicit updated_at was not kept';
  update public.coach_debriefs set error = 'internal', claimed_at = null where id = ny_id;
  assert (select updated_at from public.coach_debriefs where id = ny_id) = now(), 'update without updated_at did not stamp now()';
  -- sending the value it already has is the same as not sending it
  update public.coach_debriefs set updated_at = '2020-01-01 00:00:00+00' where id = ny_id;
  update public.coach_debriefs set error = 'ai_unavailable', updated_at = '2020-01-01 00:00:00+00' where id = ny_id;
  assert (select updated_at from public.coach_debriefs where id = ny_id) = now(), 'unchanged updated_at was not re-stamped';
  raise notice 'ok 7d: updated_at from the database clock';
end $$;

-- 8. Unknown timezones are refused (they would break enqueue for everyone), including POSIX
--    forms like 'UTC+7' that AT TIME ZONE accepts; real zones are accepted.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a4');
do $$
declare
  tz text;
begin
  foreach tz in array array['Mars/Base', 'UTC+7', ''] loop
    begin
      update public.coach_settings set timezone = tz where user_id = '00000000-0000-0000-0000-0000000000a1';
      assert false, format('update accepted timezone %L', tz);
    exception when sqlstate '22023' then
      null;
    end;
    begin
      insert into public.coach_settings (user_id, timezone) values ('00000000-0000-0000-0000-0000000000a4', tz);
      assert false, format('insert accepted timezone %L', tz);
    exception when sqlstate '22023' then
      null;
    end;
  end loop;
  update public.coach_settings set timezone = 'UTC' where user_id = '00000000-0000-0000-0000-0000000000a1';
  update public.coach_settings set timezone = 'Asia/Phnom_Penh' where user_id = '00000000-0000-0000-0000-0000000000a1';
  insert into public.coach_settings (user_id, timezone) values ('00000000-0000-0000-0000-0000000000a4', 'America/New_York');
  assert (select timezone from public.coach_settings where user_id = '00000000-0000-0000-0000-0000000000a4') = 'America/New_York';
  delete from public.coach_settings where user_id = '00000000-0000-0000-0000-0000000000a4';
  delete from auth.users where id = '00000000-0000-0000-0000-0000000000a4';
  raise notice 'ok 8: timezone check';
end $$;

-- 8b. The timezone is checked only when it changes: an unrelated update of a row that already
--     holds a value the check would refuse still works.
alter table public.coach_settings disable trigger coach_settings_before_write;
update public.coach_settings set timezone = 'UTC+7' where user_id = '00000000-0000-0000-0000-0000000000a2';
alter table public.coach_settings enable trigger coach_settings_before_write;
do $$
begin
  update public.coach_settings set language = 'km' where user_id = '00000000-0000-0000-0000-0000000000a2';
  assert (select language = 'km' and updated_at > now() - interval '1 minute' from public.coach_settings where user_id = '00000000-0000-0000-0000-0000000000a2');
  update public.coach_settings set timezone = 'Asia/Phnom_Penh', language = 'en' where user_id = '00000000-0000-0000-0000-0000000000a2';
  raise notice 'ok 8b: timezone checked only on change';
end $$;

-- 8c. The web app saves a single changed field with a PostgREST upsert, which runs as
--     insert (user_id, <the field>) ... on conflict (user_id) do update set <the same columns>.
--     The before-insert trigger still sees the proposed row, whose other columns are their defaults, and
--     must let it through; the update must leave the columns that were not sent as they are.
do $$
declare
  u uuid := '00000000-0000-0000-0000-0000000000a2';
begin
  update public.coach_settings set enabled = true, language = 'en', timezone = 'Asia/Bangkok' where user_id = u;
  insert into public.coach_settings (user_id, language) values (u, 'km')
    on conflict (user_id) do update set user_id = excluded.user_id, language = excluded.language;
  assert (select enabled and language = 'km' and timezone = 'Asia/Bangkok' from public.coach_settings where user_id = u),
    'a one-field upsert changed a column it did not send';
  insert into public.coach_settings (user_id, enabled) values (u, false)
    on conflict (user_id) do update set user_id = excluded.user_id, enabled = excluded.enabled;
  assert (select not enabled and language = 'km' and timezone = 'Asia/Bangkok' from public.coach_settings where user_id = u),
    'a second one-field upsert changed a column it did not send';
  update public.coach_settings set language = 'en', timezone = 'Asia/Phnom_Penh' where user_id = u;
  raise notice 'ok 8c: one-field upserts touch only their column';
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
  assert not has_table_privilege('authenticated', 'public.coach_debriefs', 'insert');
  assert not has_table_privilege('authenticated', 'public.coach_debriefs', 'delete');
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

-- 11b. Users cannot write debriefs directly, not even their own.
do $$
begin
  begin
    insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end)
    values ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-01-02', '2026-01-02');
    assert false, 'authenticated inserted a debrief';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.coach_debriefs set content = '{}'::jsonb;
    assert false, 'authenticated updated a debrief';
  exception when insufficient_privilege then
    null;
  end;
  begin
    delete from public.coach_debriefs;
    assert false, 'authenticated deleted a debrief';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'ok 11b: users cannot write debriefs';
end $$;
reset role;

-- 12. Chat rows: users read their own and add or delete only advisor rows. The coach rows are
--     written with the service role, so the API can't forge or erase them. (The advisor never
--     updates a message, so users get no update policy either.)
insert into public.ai_chat_messages (id, user_id, account_id, role, content, channel) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'user', 'u1 advisor', 'advisor'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'assistant', 'u1 coach', 'coach'),
  ('c2000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000002', 'user', 'u2 advisor', 'advisor');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$
declare
  n int;
  u1 uuid := '00000000-0000-0000-0000-0000000000a1';
  a1 uuid := 'a1000000-0000-0000-0000-000000000001';
  some_debrief uuid := (select id from public.coach_debriefs where kind = 'daily' limit 1);
begin
  -- reads: both of u1's rows (advisor and coach), none of u2's
  assert (select count(*) from public.ai_chat_messages) = 2, 'u1 should see exactly its own 2 rows';
  assert (select count(*) from public.ai_chat_messages where channel = 'coach') = 1, 'u1 cannot read its coach row';
  assert not exists (select 1 from public.ai_chat_messages where user_id <> u1), 'u1 sees another user''s row';

  -- insert: advisor works (channel defaults to advisor, as the advisor sends it)
  insert into public.ai_chat_messages (user_id, account_id, role, content) values (u1, a1, 'user', 'new advisor row');
  insert into public.ai_chat_messages (user_id, account_id, role, content, channel) values (u1, a1, 'user', 'explicit advisor row', 'advisor');
  -- insert: coach, advisor tied to a debrief, and someone else's row are refused
  begin
    insert into public.ai_chat_messages (user_id, account_id, role, content, channel) values (u1, a1, 'assistant', 'forged', 'coach');
    assert false, 'coach row inserted by a user';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ai_chat_messages (user_id, account_id, role, content, debrief_id) values (u1, a1, 'user', 'tied', some_debrief);
    assert false, 'advisor row tied to a debrief inserted by a user';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ai_chat_messages (user_id, account_id, role, content)
    values ('00000000-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000002', 'user', 'as someone else');
    assert false, 'row inserted for another user';
  exception when insufficient_privilege then null;
  end;

  -- update: nobody (own advisor row changes nothing)
  update public.ai_chat_messages set content = 'edited' where id = 'c1000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'user updated a chat row';

  -- delete: the coach row survives, an advisor row goes
  delete from public.ai_chat_messages where id = 'c1000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  assert n = 0, format('user deleted %s coach rows', n);
  delete from public.ai_chat_messages where id = 'c1000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 1, 'user could not delete its advisor row';
  -- the advisor's "clear history" deletes everything of the user's for the account: only advisor rows go
  delete from public.ai_chat_messages where user_id = u1 and account_id = a1;
  assert (select count(*) from public.ai_chat_messages) = 1, 'clear history should leave only the coach row';
end $$;
reset role;
do $$
begin
  assert (select content from public.ai_chat_messages where id = 'c1000000-0000-0000-0000-000000000002') = 'u1 coach', 'coach row changed or erased';
  assert exists (select 1 from public.ai_chat_messages where id = 'c2000000-0000-0000-0000-000000000003'), 'u2 row erased';
  assert not exists (select 1 from public.ai_chat_messages where content in ('forged', 'tied', 'as someone else', 'edited')), 'a refused write got in';
  assert (select count(*) from public.ai_chat_messages) = 2, 'unexpected chat rows';
  raise notice 'ok 12: chat policies';
end $$;
