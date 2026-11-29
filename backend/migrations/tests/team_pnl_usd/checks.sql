-- Checks for backend/migrations/2026-11-29_team_pnl_usd.sql.
-- Run by run.sh with psql -v ON_ERROR_STOP=1; any failed check raises and stops the script.

-- Calls fn as `role`, signed in as `sub` (null: signed out), and returns its result.
create function pg_temp.call_as(role text, sub text, query text) returns jsonb
language plpgsql
as $$
declare out jsonb;
begin
  perform set_config('request.jwt.claim.sub', coalesce(sub, ''), true);
  execute format('set local role %I', role);
  execute query into out;
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  return out;
end;
$$;

-- 1. Leaderboard: mixed cent / USD members are summed in USD, and ranked by it.
do $$
declare
  r text;
  lb jsonb;
  alpha jsonb;
  beta jsonb;
begin
  foreach r in array array['anon', 'authenticated'] loop
    lb := pg_temp.call_as(r, case when r = 'anon' then null else '00000000-0000-0000-0000-0000000000c9' end,
      'select public.get_teams_leaderboard(50, 0)');
    if jsonb_array_length(lb -> 'entries') <> 2 then
      raise exception '% leaderboard should list 2 teams, got %', r, lb;
    end if;
    select e into alpha from jsonb_array_elements(lb -> 'entries') e where e ->> 'team_name' = 'Alpha';
    select e into beta from jsonb_array_elements(lb -> 'entries') e where e ->> 'team_name' = 'Beta';
    if (alpha ->> 'total_pnl')::numeric <> 600 then
      raise exception 'Alpha should total $600 (100 USD + 50000 cents), got %', alpha ->> 'total_pnl';
    end if;
    if (beta ->> 'total_pnl')::numeric <> 1000 then
      raise exception 'Beta should total $1000, got %', beta ->> 'total_pnl';
    end if;
    if (beta ->> 'rank_pnl')::int <> 1 or (alpha ->> 'rank_pnl')::int <> 2
       or lb -> 'entries' -> 0 ->> 'team_name' <> 'Beta' then
      raise exception 'Beta ($1000) should rank above Alpha ($600): %', lb -> 'entries';
    end if;
    -- The unpublished account still does not count; trades and members are unchanged.
    if (alpha ->> 'trade_count')::int <> 14 or (alpha ->> 'wins')::int <> 9
       or (alpha ->> 'member_count')::int <> 3 or (alpha ->> 'win_rate')::int <> 64 then
      raise exception 'Alpha counts changed: %', alpha;
    end if;
    -- Invite codes stay hidden from the leaderboard.
    if exists (select 1 from jsonb_array_elements(lb -> 'entries') e where e ? 'invite_code') then
      raise exception 'leaderboard must not return invite_code';
    end if;
  end loop;
  -- p_min_trades still filters on the trade count.
  lb := pg_temp.call_as('anon', null, 'select public.get_teams_leaderboard(50, 6)');
  if jsonb_array_length(lb -> 'entries') <> 1 or lb -> 'entries' -> 0 ->> 'team_name' <> 'Alpha' then
    raise exception 'p_min_trades = 6 should keep only Alpha, got %', lb;
  end if;
end $$;

-- 2. Team details: every member P&L is in USD, ranked by it; the app sums these for the team.
do $$
declare
  d jsonb;
  bo jsonb;
  ann jsonb;
  cy jsonb;
  total numeric;
begin
  d := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-0000000000c9',
    'select public.get_team_details(''10000000-0000-0000-0000-00000000000a'')');
  select m into bo from jsonb_array_elements(d -> 'members') m where m ->> 'display_name' = 'Bo';
  select m into ann from jsonb_array_elements(d -> 'members') m where m ->> 'display_name' = 'Ann';
  select m into cy from jsonb_array_elements(d -> 'members') m where m ->> 'display_name' = 'Cy';
  if (bo ->> 'total_pnl')::numeric <> 500 then
    raise exception 'cent member should show $500 (50000 cents), got %', bo ->> 'total_pnl';
  end if;
  if (ann ->> 'total_pnl')::numeric <> 100 then
    raise exception 'USD member should show $100, got %', ann ->> 'total_pnl';
  end if;
  if (bo ->> 'rank_pnl')::int <> 1 or (ann ->> 'rank_pnl')::int <> 2 or (cy ->> 'rank_pnl')::int <> 3 then
    raise exception 'members should rank Bo ($500), Ann ($100), Cy (unpublished, $0): %', d -> 'members';
  end if;
  if cy ->> 'account_id' is not null or (cy ->> 'total_pnl')::numeric <> 0 then
    raise exception 'an unpublished account must not show: %', cy;
  end if;
  -- Profit factor is a ratio of the same account's amounts: unchanged by the unit.
  if (bo ->> 'profit_factor')::numeric <> 6 or (ann ->> 'profit_factor')::numeric <> 3 then
    raise exception 'profit factors changed: Bo %, Ann %', bo ->> 'profit_factor', ann ->> 'profit_factor';
  end if;
  if (bo ->> 'trade_count')::int <> 10 or (bo ->> 'win_rate')::int <> 60 then
    raise exception 'Bo counts changed: %', bo;
  end if;
  select sum((m ->> 'total_pnl')::numeric) into total from jsonb_array_elements(d -> 'members') m;
  if total <> 600 then
    raise exception 'members should add up to the leaderboard total $600, got %', total;
  end if;
end $$;

-- 3. Invite code: only the team's own members get it.
do $$
declare d jsonb;
begin
  d := pg_temp.call_as('anon', null, 'select public.get_team_details(''10000000-0000-0000-0000-00000000000a'')');
  if d -> 'team' ->> 'invite_code' is not null or not (d -> 'team' ? 'invite_code') then
    raise exception 'signed-out visitors should get a null invite_code, got %', d -> 'team';
  end if;
  d := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-0000000000c9',
    'select public.get_team_details(''10000000-0000-0000-0000-00000000000a'')');
  if d -> 'team' ->> 'invite_code' is not null then
    raise exception 'a non-member should get a null invite_code, got %', d -> 'team';
  end if;
  d := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-0000000000b4',
    'select public.get_team_details(''10000000-0000-0000-0000-00000000000a'')');
  if d -> 'team' ->> 'invite_code' is not null then
    raise exception 'a member of another team should get a null invite_code, got %', d -> 'team';
  end if;
  d := pg_temp.call_as('authenticated', '00000000-0000-0000-0000-0000000000a2',
    'select public.get_team_details(''10000000-0000-0000-0000-00000000000a'')');
  if d -> 'team' ->> 'invite_code' is distinct from 'ALPHA1' then
    raise exception 'a member should get the invite code, got %', d -> 'team';
  end if;
  d := pg_temp.call_as('anon', null, 'select public.get_team_details(''10000000-0000-0000-0000-0000000000ff'')');
  if d is not null then
    raise exception 'an unknown team should return null, got %', d;
  end if;
end $$;

-- 4. Grants, security and the teams column privileges are exactly as before the migration.
do $$
declare
  diff int;
begin
  select count(*) into diff from (
    (select * from public.harness_fn_before
     except
     select p.proname::text, p.prosecdef, p.proconfig, p.provolatile, p.proowner,
            coalesce(p.proacl::text, ''), pg_get_function_identity_arguments(p.oid), pg_get_function_result(p.oid)
     from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname in ('get_teams_leaderboard', 'get_team_details'))
    union all
    (select p.proname::text, p.prosecdef, p.proconfig, p.provolatile, p.proowner,
            coalesce(p.proacl::text, ''), pg_get_function_identity_arguments(p.oid), pg_get_function_result(p.oid)
     from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname in ('get_teams_leaderboard', 'get_team_details')
     except
     select * from public.harness_fn_before)
  ) d;
  if diff <> 0 or (select count(*) from public.harness_fn_before) <> 2 then
    raise exception 'function grants / security / signature changed';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('get_teams_leaderboard', 'get_team_details')) <> 2 then
    raise exception 'expected exactly one get_teams_leaderboard and one get_team_details';
  end if;
  if not (select bool_and(prosecdef) from pg_proc where pronamespace = 'public'::regnamespace
          and proname in ('get_teams_leaderboard', 'get_team_details'))
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
                and proname in ('get_teams_leaderboard', 'get_team_details')
                and proconfig is distinct from array['search_path=public']) then
    raise exception 'both functions should stay security definer with search_path=public';
  end if;
  if not has_function_privilege('anon', 'public.get_teams_leaderboard(integer, integer)', 'execute')
     or not has_function_privilege('authenticated', 'public.get_team_details(uuid)', 'execute') then
    raise exception 'anon / authenticated lost execute';
  end if;
  if (select coalesce(relacl::text, '') from pg_class where oid = 'public.teams'::regclass)
     is distinct from (select relacl from public.harness_teams_acl_before)
     or exists (
       select attname::text, coalesce(attacl::text, '') from pg_attribute
       where attrelid = 'public.teams'::regclass and attnum > 0 and not attisdropped
       except select * from public.harness_teams_colacl_before) then
    raise exception 'public.teams privileges changed';
  end if;
  if has_column_privilege('anon', 'public.teams', 'invite_code', 'select')
     or has_column_privilege('authenticated', 'public.teams', 'invite_code', 'select')
     or not has_column_privilege('authenticated', 'public.teams', 'name', 'select') then
    raise exception 'teams.invite_code must stay unreadable to the API roles (name readable)';
  end if;
end $$;

select 'all migration checks passed' as result;
