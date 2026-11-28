-- Hide team invite codes from everyone but the team's own members.
--
-- Teams stay open: anyone signed in can still join any team from Browse (join_team by id).
-- The invite code is only a shortcut members share, so it is no longer sent to other users or to
-- signed-out visitors:
--   * get_teams_leaderboard no longer returns invite_code.
--   * get_team_details returns invite_code only when the caller is a member of that team
--     (create_team and join_team return get_team_details, so the creator / joiner gets it).
--   * Direct REST reads of public.teams can no longer select the invite_code column.
--     join_team still looks codes up: it is SECURITY DEFINER and runs as the owner.
--
-- Deploy the frontend first: admin "Delete team" asks for `select=id` in its returned rows, which
-- works before and after this migration (a `return=representation` of * would fail after it).

CREATE OR REPLACE FUNCTION public.get_teams_leaderboard(p_limit integer DEFAULT 50, p_min_trades integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  lim int := greatest(1, least(coalesce(p_limit, 50), 100));
  rows jsonb;
begin
  select coalesce(
    jsonb_agg(row_to_json(ranked)::jsonb order by ranked.rank_pnl),
    '[]'::jsonb
  )
  into rows
  from (
    select
      row_number() over (order by ts.total_pnl desc nulls last, ts.member_count desc, ts.trade_count desc) as rank_pnl,
      ts.team_id,
      ts.team_name,
      ts.team_tag,
      ts.description,
      ts.color,
      ts.created_at,
      ts.leader_name,
      ts.member_count,
      ts.trade_count,
      ts.wins,
      ts.losses,
      round(ts.total_pnl::numeric, 2) as total_pnl,
      case
        when ts.trade_count > 0 then round((ts.wins::numeric / ts.trade_count::numeric) * 100)
        else 0
      end as win_rate
    from (
      select
        t.id as team_id,
        t.name as team_name,
        t.tag as team_tag,
        t.description,
        t.color,
        t.created_at,
        coalesce(
          nullif(trim(p_leader.display_name), ''),
          'Leader'
        ) as leader_name,
        count(distinct tm.user_id)::int as member_count,
        coalesce(sum(s.trade_count), 0)::int as trade_count,
        coalesce(sum(s.wins), 0)::int as wins,
        coalesce(sum(s.losses), 0)::int as losses,
        coalesce(sum(s.total_pnl), 0)::float8 as total_pnl
      from public.teams t
      left join public.team_members tm_leader on tm_leader.team_id = t.id and tm_leader.role = 'leader'
      left join public.profiles p_leader on p_leader.id = tm_leader.user_id
      left join public.team_members tm on tm.team_id = t.id
      left join public.trading_accounts a on a.id = tm.account_id and a.is_public = true
      left join public.account_trade_stats s on s.account_id = a.id
      group by t.id, t.name, t.tag, t.description, t.color, t.created_at, p_leader.display_name
    ) ts
    where ts.trade_count >= coalesce(p_min_trades, 0)
    order by ts.total_pnl desc nulls last, ts.member_count desc
    limit lim
  ) ranked;

  return jsonb_build_object(
    'entries', rows,
    'limit', lim
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_team_details(p_team_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  team_rec record;
  members_json jsonb;
begin
  select
    t.id, t.name, t.tag, t.description, t.color,
    -- Only the team's own members get the code (to share it); others see null.
    case
      when exists (
        select 1 from public.team_members me
        where me.team_id = t.id and me.user_id = auth.uid()
      ) then t.invite_code
    end as invite_code,
    t.created_at, t.created_by
  into team_rec
  from public.teams t
  where t.id = p_team_id;

  if team_rec.id is null then
    return null;
  end if;

  select coalesce(
    jsonb_agg(row_to_json(m_ranked)::jsonb order by m_ranked.rank_pnl),
    '[]'::jsonb
  )
  into members_json
  from (
    select
      row_number() over (order by ms.total_pnl desc nulls last, ms.trade_count desc) as rank_pnl,
      ms.member_id,
      ms.user_id,
      ms.role,
      ms.joined_at,
      ms.display_name,
      ms.account_id,
      ms.account_name,
      ms.share_token,
      ms.account_type,
      ms.trade_count,
      ms.wins,
      ms.losses,
      round(ms.total_pnl::numeric, 2) as total_pnl,
      case
        when ms.trade_count > 0 then round((ms.wins::numeric / ms.trade_count::numeric) * 100)
        else 0
      end as win_rate,
      case
        when ms.gross_loss > 0 then round((ms.gross_win / ms.gross_loss)::numeric, 2)
        else null
      end as profit_factor
    from (
      select
        tm.id as member_id,
        tm.user_id,
        tm.role,
        tm.joined_at,
        coalesce(
          nullif(trim(p.display_name), ''),
          'Trader'
        ) as display_name,
        a.id as account_id,
        a.name as account_name,
        a.share_token,
        a.account_type,
        coalesce(s.trade_count, 0)::int as trade_count,
        coalesce(s.wins, 0)::int as wins,
        coalesce(s.losses, 0)::int as losses,
        coalesce(s.total_pnl, 0)::float8 as total_pnl,
        coalesce(s.gross_win, 0)::float8 as gross_win,
        coalesce(s.gross_loss, 0)::float8 as gross_loss
      from public.team_members tm
      left join public.profiles p on p.id = tm.user_id
      left join public.trading_accounts a on a.id = tm.account_id and a.is_public = true
      left join public.account_trade_stats s on s.account_id = a.id
      where tm.team_id = p_team_id
    ) ms
    order by ms.total_pnl desc nulls last, ms.trade_count desc
  ) m_ranked;

  return jsonb_build_object(
    'team', row_to_json(team_rec),
    'members', members_json
  );
end;
$function$;

-- Column privileges: every column of public.teams except invite_code stays readable.
revoke select on table public.teams from anon, authenticated;
-- Also drop a column-level grant on invite_code, should one exist apart from the table grant.
revoke select (invite_code) on table public.teams from anon, authenticated;
grant select (id, name, tag, description, color, created_by, created_at)
  on table public.teams to anon, authenticated;
