-- Per-user daily AI coach usage. Kept apart from ai_chat_messages so deleting a chat
-- thread cannot reset the cap. Only the coach edge function (service role) touches it.
-- Apply before deploying the coach function. Safe to re-run.

begin;

create table if not exists public.coach_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null,
  used int not null default 0 check (used >= 0),
  primary key (user_id, day, kind)
);

alter table public.coach_daily_usage enable row level security;
revoke all on public.coach_daily_usage from public, anon, authenticated;
grant all on public.coach_daily_usage to service_role;

-- Atomically takes one unit. Returns the new count, or null when the cap is reached.
create or replace function public.consume_coach_quota(p_user_id uuid, p_kind text, p_limit int)
returns int
language sql
security definer
set search_path = ''
as $$
  insert into public.coach_daily_usage as u (user_id, day, kind, used)
  select p_user_id, (now() at time zone 'utc')::date, p_kind, 1
  where p_limit > 0
  on conflict (user_id, day, kind)
  do update set used = u.used + 1
  where u.used < p_limit
  returning used;
$$;

revoke all on function public.consume_coach_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.consume_coach_quota(uuid, text, int) to service_role;

commit;
