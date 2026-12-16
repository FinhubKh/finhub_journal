-- AI Coach: daily "Analyze" credits per plan (Basic 3, Pro 20, Ultra 60; admins as Ultra).
-- Needs 2026-12-12_coach_credits.sql and 2026-12-17_tiers.sql. Re-runnable.
-- Test: sh backend/migrations/tests/ai_credits_plan/run.sh
--
-- coach_credit_limit(user) reads plans.limits.ai_credits_per_day for that user's plan and falls back to
-- coach_credit_limit() (the constant 3 from the credits migration) when the plan has no value.
-- coach_credits() and coach_spend_analysis() below are copied unchanged from 2026-12-12_coach_credits.sql
-- except for the one line that picks v_limit (so they now use the user's limit).

begin;

set local lock_timeout = '5s';

create or replace function public.coach_credit_limit(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (p.limits ->> 'ai_credits_per_day')::integer
       from public.plans p
      where p.key = case
        when exists (select 1 from public.profiles pr where pr.id = p_user_id and pr.role = 'admin') then 'ultra'
        else public.user_plan_key(p_user_id)
      end),
    public.coach_credit_limit())
$$;
revoke all on function public.coach_credit_limit(uuid) from public, anon, authenticated;
grant execute on function public.coach_credit_limit(uuid) to service_role;

create or replace function public.coach_credits(p_now timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_zone text;
  v_day date;
  v_used integer;
  v_limit integer;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  v_limit := public.coach_credit_limit(v_user);
  v_zone := coalesce((select s.timezone from public.coach_settings s where s.user_id = v_user), 'Asia/Phnom_Penh');
  v_day := (p_now at time zone v_zone)::date;
  select count(*)::integer into v_used
    from public.coach_credit_uses u
   where u.user_id = v_user and u.local_day = v_day and u.refunded_at is null;
  return jsonb_build_object(
    'limit', v_limit,
    'used', v_used,
    'left', greatest(v_limit - v_used, 0),
    'resets_at', ((v_day + 1)::timestamp at time zone v_zone)
  );
end $$;

create or replace function public.coach_spend_analysis(
  p_user_id uuid, p_account_id uuid, p_day date, p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := public.coach_credit_limit(p_user_id);
  v_zone text;
  v_today date;
  v_used integer;
  v_pressed integer;
  v_row public.coach_debriefs;
  v_use_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('coach_credits:' || p_user_id::text));

  if not exists (select 1 from public.trading_accounts a where a.id = p_account_id and a.user_id = p_user_id) then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  select s.timezone into v_zone from public.coach_settings s where s.user_id = p_user_id and s.enabled;
  if v_zone is null then
    return jsonb_build_object('outcome', 'coach_off');
  end if;

  v_today := (p_now at time zone v_zone)::date;
  -- v_used: credits spent today (refunded ones given back). v_pressed: every press today, refunds included.
  select (count(*) filter (where u.refunded_at is null))::integer, count(*)::integer into v_used, v_pressed
    from public.coach_credit_uses u
   where u.user_id = p_user_id and u.local_day = v_today;

  if p_day is null
     or p_day < v_today - 89
     or p_day > greatest(v_today, (p_now at time zone 'UTC')::date)
     or not exists (select 1 from public.trades t
                     where t.account_id = p_account_id and t.user_id = p_user_id and t.date = p_day) then
    return jsonb_build_object('outcome', 'bad_day', 'left', greatest(v_limit - v_used, 0));
  end if;

  if v_used >= v_limit then
    return jsonb_build_object('outcome', 'no_credits', 'left', 0);
  end if;

  -- Hard cap on presses, refunded ones included. A failed write refunds its credit, so without this a
  -- trader (or a script) could press again and again while the AI is down or the reply keeps failing,
  -- and every press is a paid AI call. Twice the limit leaves room for a few honest failures.
  if v_pressed >= 2 * v_limit then
    return jsonb_build_object('outcome', 'no_credits', 'left', greatest(v_limit - v_used, 0));
  end if;

  -- The row may not exist yet; the cron may insert it at the same moment, hence on conflict.
  insert into public.coach_debriefs (user_id, account_id, kind, period_start, period_end)
  values (p_user_id, p_account_id, 'daily', p_day, p_day)
  on conflict (account_id, kind, period_start) do nothing;

  select * into v_row
    from public.coach_debriefs d
   where d.account_id = p_account_id and d.kind = 'daily' and d.period_start = p_day
   for update;

  -- Someone (the cron worker, another tab) is writing it right now: spend nothing.
  if v_row.status = 'running' and v_row.claimed_at >= p_now - interval '5 minutes' then
    return jsonb_build_object('outcome', 'busy', 'left', v_limit - v_used);
  end if;

  -- A write that failed (its credit was refunded) leaves the row pending or stale with an error and a
  -- retry time. The worker retries it on its own, with back-off; a press must not re-claim it for free
  -- before then, or each press would be another AI call at no cost.
  if v_row.status in ('pending', 'stale') and v_row.error is not null and v_row.next_attempt_at > p_now then
    return jsonb_build_object('outcome', 'busy', 'left', greatest(v_limit - v_used, 0));
  end if;

  -- A fresh write: old text, grade and regenerations stay until the new text is saved.
  update public.coach_debriefs
     set status = 'running', attempts = 1, next_attempt_at = p_now, error = null,
         claimed_at = p_now, updated_at = p_now
   where id = v_row.id
  returning * into v_row;

  insert into public.coach_credit_uses (user_id, debrief_id, local_day)
  values (p_user_id, v_row.id, v_today)
  returning id into v_use_id;

  return jsonb_build_object(
    'outcome', 'ok',
    'debrief', to_jsonb(v_row),
    'credit_use_id', v_use_id,
    'left', v_limit - v_used - 1
  );
end $$;

revoke all on function public.coach_credits(timestamptz) from public, anon;
revoke all on function public.coach_spend_analysis(uuid, uuid, date, timestamptz) from public, anon, authenticated;
grant execute on function public.coach_credits(timestamptz) to authenticated, service_role;
grant execute on function public.coach_spend_analysis(uuid, uuid, date, timestamptz) to service_role;

commit;
