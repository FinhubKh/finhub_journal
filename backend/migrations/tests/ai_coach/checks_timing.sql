-- AI Coach timing and stale-window checks, run after checks.sql. They need a clean queue (checks.sql
-- leaves rows in odd states) and their own trades, so they live here: every block starts by
-- emptying coach_debriefs and sees only its own rows. Times are pinned with enqueue_coach_debriefs(p_now).
-- Supabase runs in UTC; p_now::date in the stale window follows the session zone.
set timezone = 'UTC';

-- a3 (New York, enabled): a trade in each week the blocks below look at.
insert into public.trades (user_id, account_id, date, result, pnl_usd) values
  ('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-03', 'win', 10),  -- Thu, week of 30 Nov
  ('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-12-11', 'win', 10),  -- Fri, week of 7 Dec
  ('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-03-11', 'win', 10),  -- Wed, week of 9 Mar (EDT began Sun 8 Mar)
  ('00000000-0000-0000-0000-0000000000a3', 'a3000000-0000-0000-0000-000000000003', '2026-11-04', 'win', 10);  -- Wed, week of 2 Nov (EST began Sun 1 Nov)

-- 13. New York, winter: the weekly is due from Saturday 08:00 EST (13:00 UTC), not a minute earlier.
--     Before that, the most recent due week is the one before.
do $$
begin
  delete from public.coach_debriefs;
  perform public.enqueue_coach_debriefs('2026-12-12 12:59:00+00');   -- Sat 07:59 EST
  assert exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-30'
                   and account_id = 'a3000000-0000-0000-0000-000000000003'), 'previous week should be due at Sat 07:59';
  assert not exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-12-07'
                       and account_id = 'a3000000-0000-0000-0000-000000000003'), 'week of 7 Dec queued before Sat 08:00 EST';
  perform public.enqueue_coach_debriefs('2026-12-12 13:00:00+00');   -- Sat 08:00 EST
  assert (select period_end from public.coach_debriefs where kind = 'weekly' and period_start = '2026-12-07'
            and account_id = 'a3000000-0000-0000-0000-000000000003') = '2026-12-11', 'week of 7 Dec not queued at Sat 08:00 EST';
  raise notice 'ok 13: NY weekly boundary (EST)';
end $$;

-- 14. Daylight saving: in EDT (UTC-4) the same Saturday 08:00 is 12:00 UTC; in EST it is 13:00 UTC.
do $$
begin
  delete from public.coach_debriefs;
  perform public.enqueue_coach_debriefs('2026-03-14 11:59:00+00');   -- Sat 07:59 EDT
  assert not exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-03-09'
                       and account_id = 'a3000000-0000-0000-0000-000000000003'), 'week of 9 Mar queued before Sat 08:00 EDT';
  perform public.enqueue_coach_debriefs('2026-03-14 12:00:00+00');   -- Sat 08:00 EDT
  assert exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-03-09' and period_end = '2026-03-13'
                   and account_id = 'a3000000-0000-0000-0000-000000000003'), 'week of 9 Mar not queued at Sat 08:00 EDT';

  delete from public.coach_debriefs;
  perform public.enqueue_coach_debriefs('2026-11-07 12:59:00+00');   -- Sat 07:59 EST (clocks went back on 1 Nov)
  assert not exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-02'
                       and account_id = 'a3000000-0000-0000-0000-000000000003'), 'week of 2 Nov queued before Sat 08:00 EST';
  perform public.enqueue_coach_debriefs('2026-11-07 13:00:00+00');   -- Sat 08:00 EST
  assert exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-02' and period_end = '2026-11-06'
                   and account_id = 'a3000000-0000-0000-0000-000000000003'), 'week of 2 Nov not queued at Sat 08:00 EST';
  raise notice 'ok 14: weekly boundary across daylight saving';
end $$;

-- 15. Phnom Penh (UTC+7, no DST): Saturday 08:00 is 01:00 UTC.
--     On Sunday the previous Monday-Friday week is still due.
do $$
begin
  delete from public.coach_debriefs;
  perform public.enqueue_coach_debriefs('2026-12-05 00:59:00+00');   -- Sat 07:59 Phnom Penh
  assert not exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-30'
                       and account_id = 'a1000000-0000-0000-0000-000000000001'), 'week of 30 Nov queued before Sat 08:00';
  perform public.enqueue_coach_debriefs('2026-12-05 01:00:00+00');   -- Sat 08:00 Phnom Penh
  assert exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-30' and period_end = '2026-12-04'
                   and account_id = 'a1000000-0000-0000-0000-000000000001'), 'week of 30 Nov not queued at Sat 08:00';

  delete from public.coach_debriefs;
  perform public.enqueue_coach_debriefs('2026-12-06 03:00:00+00');   -- Sun 10:00 Phnom Penh
  assert exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-30' and period_end = '2026-12-04'
                   and account_id = 'a1000000-0000-0000-0000-000000000001'), 'Sunday: previous Mon-Fri week not due';
  assert not exists (select 1 from public.coach_debriefs where kind = 'weekly' and period_start = '2026-12-07'), 'Sunday: next week queued';
  raise notice 'ok 15: Saturday boundary and Sunday';
end $$;

-- 16. Stale window and guards. With p_now = 2026-12-12 13:00 UTC, only periods ending on or after
--     28 Nov are looked at; disabled users are never flagged; a changed count flags an enabled user.
do $$
begin
  delete from public.coach_debriefs;
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end, status, trade_count, regenerations) values
    ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-11-27', '2026-11-27', 'ready', 5, 0),  -- 15 days old
    ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-11-28', '2026-11-28', 'ready', 5, 0),  -- 14 days old
    ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-12-10', '2026-12-10', 'ready', 0, 0),  -- real count 1
    ('00000000-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-000000000002', 'daily', '2026-12-09', '2026-12-09', 'ready', 0, 0);  -- real count 1, user disabled
  perform public.enqueue_coach_debriefs('2026-12-12 13:00:00+00');
  assert (select status from public.coach_debriefs where period_start = '2026-11-27') = 'ready', 'flagged outside the 14-day window';
  assert (select status from public.coach_debriefs where period_start = '2026-11-28') = 'stale', 'not flagged on the window edge';
  assert (select status from public.coach_debriefs where period_start = '2026-12-10') = 'stale', 'changed count not flagged';
  assert (select status from public.coach_debriefs where account_id = 'a2000000-0000-0000-0000-000000000002') = 'ready', 'disabled user flagged';
  raise notice 'ok 16: stale window and disabled users';
end $$;

-- 17. The worker reads at most 1000 trades, so a count above 1000 is compared as 1000: 1001 real
--     trades with trade_count 1000 is unchanged, trade_count 999 is not.
do $$
begin
  delete from public.coach_debriefs;
  insert into public.trades (user_id, account_id, date, result, pnl_usd)
  select '00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', '2026-12-02', 'win', 1
  from generate_series(1, 1001);
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end, status, trade_count, regenerations) values
    ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'daily', '2026-12-02', '2026-12-02', 'ready', 1000, 0),
    ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'weekly', '2026-11-30', '2026-12-04', 'ready', 999, 0);
  perform public.enqueue_coach_debriefs('2026-12-12 13:00:00+00');
  assert (select status from public.coach_debriefs where kind = 'daily' and period_start = '2026-12-02') = 'ready', '1001 trades vs 1000 flagged as changed';
  assert (select status from public.coach_debriefs where kind = 'weekly' and period_start = '2026-11-30') = 'stale', '999 vs 1000 not flagged';
  delete from public.trades where date = '2026-12-02' and user_id = '00000000-0000-0000-0000-0000000000a1';
  raise notice 'ok 17: trade count capped at 1000';
end $$;

-- 18. Tokyo (UTC+9): trades.date is the UTC date of the close, so UTC day D ends at 09:00 Tokyo on D+1,
--     three hours after the 06:00 cut-off. A daily for D is due only once both have passed.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a5');
insert into public.trading_accounts (id, user_id, name) values
  ('a5000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000a5', 'Tokyo');
insert into public.trades (user_id, account_id, date, result, pnl_usd) values
  ('00000000-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-000000000005', '2026-12-09', 'win', 10);  -- D = Wed 9 Dec
insert into public.coach_settings (user_id, enabled, timezone) values
  ('00000000-0000-0000-0000-0000000000a5', true, 'Asia/Tokyo');
do $$
declare
  acct uuid := 'a5000000-0000-0000-0000-000000000005';
begin
  delete from public.coach_debriefs where account_id = acct;
  perform public.enqueue_coach_debriefs('2026-12-09 21:30:00+00');   -- Thu 10 Dec 06:30 Tokyo, still Wed 9 Dec in UTC
  assert not exists (select 1 from public.coach_debriefs where account_id = acct and kind = 'daily'),
    'daily for 9 Dec queued at 06:30 Tokyo, before the UTC day ended';
  perform public.enqueue_coach_debriefs('2026-12-09 23:59:59+00');   -- 08:59:59 Tokyo
  assert not exists (select 1 from public.coach_debriefs where account_id = acct and kind = 'daily'),
    'daily for 9 Dec queued one second before 00:00 UTC';
  perform public.enqueue_coach_debriefs('2026-12-10 00:00:00+00');   -- 09:00 Tokyo
  assert exists (select 1 from public.coach_debriefs where account_id = acct and kind = 'daily' and period_start = '2026-12-09'),
    'daily for 9 Dec not queued at 00:00 UTC';

  delete from public.coach_debriefs where account_id = acct;
  perform public.enqueue_coach_debriefs('2026-12-10 00:05:00+00');   -- 09:05 Tokyo
  assert (select count(*) from public.coach_debriefs where account_id = acct and kind = 'daily'
            and period_start = '2026-12-09' and period_end = '2026-12-09') = 1,
    'daily for 9 Dec not queued at 09:05 Tokyo';
  raise notice 'ok 18: Tokyo daily waits for the UTC day to end';
end $$;

-- 19. Where the UTC day ends before the 06:00 cut-off (New York: 06:00 EST is 11:00 UTC), the local
--     06:00 rule is still the one that decides: Fri 11 Dec is due at 06:00 EST on Sat 12 Dec, not before.
do $$
declare
  acct uuid := 'a3000000-0000-0000-0000-000000000003';
begin
  delete from public.coach_debriefs where account_id = acct;
  perform public.enqueue_coach_debriefs('2026-12-12 10:59:00+00');   -- Sat 05:59 EST
  assert not exists (select 1 from public.coach_debriefs where account_id = acct and kind = 'daily' and period_start = '2026-12-11'),
    'NY daily queued before 06:00 local';
  perform public.enqueue_coach_debriefs('2026-12-12 11:00:00+00');   -- Sat 06:00 EST
  assert exists (select 1 from public.coach_debriefs where account_id = acct and kind = 'daily' and period_start = '2026-12-11'),
    'NY daily not queued at 06:00 local';
  raise notice 'ok 19: the local 06:00 cut-off still applies west of UTC+6';
end $$;

-- Leave only the shared fixtures behind (the SKIP LOCKED test in run.sh needs the other rows).
delete from public.coach_debriefs where account_id = 'a5000000-0000-0000-0000-000000000005';
delete from public.coach_settings where user_id = '00000000-0000-0000-0000-0000000000a5';
delete from public.trades where user_id = '00000000-0000-0000-0000-0000000000a5';
delete from public.trading_accounts where user_id = '00000000-0000-0000-0000-0000000000a5';
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a5';
