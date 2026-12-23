-- Align trade statistics with MT5 chronological calculation rules:
-- 1. Order trades chronologically by COALESCE(close_time, open_time, date::timestamptz), ticket, id
--    instead of (date, created_at, id), which scrambled batch-synced MT5 trades by random UUID.
-- 2. Floor running drawdown peak at 0 (GREATEST(0, MAX(cum))) so losses from trade #1 count properly.
-- 3. Compute Portfolio Max Drawdown trade-by-trade chronologically (scaled for cent accounts) instead
--    of daily-grouped sums that masked intraday drawdowns.
-- 4. Normalize Portfolio avgR against portfolio average loss so avgR never contradicts Expectancy
--    when mixing cent and USD accounts.
-- Re-runnable.

begin;

set local lock_timeout = '5s';

create or replace function public.refresh_account_trade_stats(p_account_ids uuid[])
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_account_ids is null or array_length(p_account_ids, 1) is null then
    return;
  end if;

  -- Lock accounts in id order so overlapping refreshes cannot deadlock.
  perform pg_advisory_xact_lock(871734, hashtext(aid::text))
  from (
    select distinct x as aid
    from unnest(p_account_ids) as x
    where x is not null
    order by 1
  ) s;

  delete from public.account_trade_stats s
  where s.account_id = any(p_account_ids)
    and not exists (
      select 1 from public.trading_accounts a where a.id = s.account_id
    );

  delete from public.account_daily_stats d
  where d.account_id = any(p_account_ids);

  insert into public.account_daily_stats (account_id, date, pnl, r_value, trades, wins, losses)
  select
    t.account_id,
    t.date,
    coalesce(sum(t.pnl_usd), 0)::float8,
    coalesce(sum(t.r_value), 0)::float8,
    count(*)::int,
    count(*) filter (where t.result = 'win')::int,
    count(*) filter (where t.result = 'loss')::int
  from public.trades t
  where t.account_id = any(p_account_ids)
  group by t.account_id, t.date
  on conflict (account_id, date) do update set
    pnl = excluded.pnl,
    r_value = excluded.r_value,
    trades = excluded.trades,
    wins = excluded.wins,
    losses = excluded.losses;

  insert into public.account_trade_stats (
    account_id, user_id, trade_count, wins, losses,
    total_pnl, gross_win, gross_loss, total_r, best_streak, worst_streak, max_dd, updated_at
  )
  select
    a.id,
    a.user_id,
    coalesce(agg.trade_count, 0),
    coalesce(agg.wins, 0),
    coalesce(agg.losses, 0),
    coalesce(agg.total_pnl, 0),
    coalesce(agg.gross_win, 0),
    coalesce(agg.gross_loss, 0),
    coalesce(r.total_r, 0),
    coalesce(st.best_streak, 0),
    coalesce(st.worst_streak, 0),
    coalesce(dd.max_dd, 0),
    now()
  from public.trading_accounts a
  left join (
    select
      t.account_id,
      count(*)::int as trade_count,
      count(*) filter (where t.result = 'win')::int as wins,
      count(*) filter (where t.result = 'loss')::int as losses,
      coalesce(sum(t.pnl_usd), 0)::float8 as total_pnl,
      coalesce(sum(t.pnl_usd) filter (where t.result = 'win'), 0)::float8 as gross_win,
      abs(coalesce(sum(t.pnl_usd) filter (where t.result = 'loss'), 0))::float8 as gross_loss
    from public.trades t
    where t.account_id = any(p_account_ids)
    group by t.account_id
  ) agg on agg.account_id = a.id
  left join lateral (
    select coalesce(sum(
      case
        when abs(coalesce(t.r_value, 0)) > 0.01 then t.r_value
        when coalesce(agg.losses, 0) > 0 and coalesce(agg.gross_loss, 0) > 0
          then coalesce(t.pnl_usd, 0) / (agg.gross_loss / agg.losses)
        else 0
      end
    ), 0)::float8 as total_r
    from public.trades t
    where t.account_id = a.id
  ) r on true
  left join lateral (
    select
      coalesce(max(cnt) filter (where result = 'win'), 0)::int as best_streak,
      coalesce(max(cnt) filter (where result = 'loss'), 0)::int as worst_streak
    from (
      select result, count(*) as cnt
      from (
        select
          result,
          (row_number() over (order by coalesce(close_time, open_time, date::timestamptz), ticket nulls last, id)
           - row_number() over (partition by result order by coalesce(close_time, open_time, date::timestamptz), ticket nulls last, id)) as grp
        from public.trades
        where account_id = a.id
          and result in ('win', 'loss')
      ) islands
      group by result, grp
    ) g
  ) st on true
  left join lateral (
    select coalesce(max(peak - cum), 0)::float8 as max_dd
    from (
      select
        cum,
        greatest(
          0::float8,
          max(cum) over (order by ts, ticket nulls last, id rows unbounded preceding)
        ) as peak
      from (
        select
          coalesce(close_time, open_time, date::timestamptz) as ts,
          ticket,
          id,
          sum(coalesce(pnl_usd, 0)) over (
            order by coalesce(close_time, open_time, date::timestamptz), ticket nulls last, id
            rows unbounded preceding
          ) as cum
        from public.trades
        where account_id = a.id
      ) c
    ) p
  ) dd on true
  where a.id = any(p_account_ids)
  on conflict (account_id) do update set
    user_id = excluded.user_id,
    trade_count = excluded.trade_count,
    wins = excluded.wins,
    losses = excluded.losses,
    total_pnl = excluded.total_pnl,
    gross_win = excluded.gross_win,
    gross_loss = excluded.gross_loss,
    total_r = excluded.total_r,
    best_streak = excluded.best_streak,
    worst_streak = excluded.worst_streak,
    max_dd = excluded.max_dd,
    updated_at = excluded.updated_at;

  perform public.refresh_account_risk_eligibility(p_account_ids);
end;
$function$;

create or replace function public.get_my_journal_bundle(p_account_id uuid default null::uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_account_id is not null and not exists (
    select 1 from public.trading_accounts a
    where a.id = p_account_id and a.user_id = uid
  ) then
    raise exception 'Account not found';
  end if;

  with accounts_scope as (
    select
      a.id,
      a.name,
      a.color,
      a.account_type,
      a.pnl_denomination,
      coalesce(s.trade_count, 0) as trade_count,
      coalesce(s.wins, 0) as wins,
      coalesce(s.losses, 0) as losses,
      coalesce(s.total_pnl, 0)::float8 as total_pnl,
      coalesce(s.gross_win, 0)::float8 as gross_win,
      coalesce(s.gross_loss, 0)::float8 as gross_loss,
      coalesce(s.total_r, 0)::float8 as total_r,
      coalesce(s.best_streak, 0) as best_streak,
      coalesce(s.worst_streak, 0) as worst_streak,
      coalesce(s.max_dd, 0)::float8 as max_dd,
      case when a.pnl_denomination = 'cent' then 0.01 else 1.0 end as usd_factor
    from public.trading_accounts a
    left join public.account_trade_stats s on s.account_id = a.id
    where a.user_id = uid
      and (p_account_id is null or a.id = p_account_id)
  ),
  stats_agg as (
    select
      coalesce(sum(trade_count), 0)::int as total,
      coalesce(sum(wins), 0)::int as wins,
      coalesce(sum(losses), 0)::int as losses,
      coalesce(sum(
        case when p_account_id is null then total_pnl * usd_factor else total_pnl end
      ), 0)::float8 as total_pnl,
      coalesce(sum(
        case when p_account_id is null then gross_win * usd_factor else gross_win end
      ), 0)::float8 as gross_win,
      coalesce(sum(
        case when p_account_id is null then gross_loss * usd_factor else gross_loss end
      ), 0)::float8 as gross_loss,
      coalesce(sum(total_r), 0)::float8 as total_r,
      coalesce(max(best_streak), 0)::int as best_streak,
      coalesce(max(worst_streak), 0)::int as worst_streak,
      case
        when p_account_id is not null then coalesce(max(max_dd), 0)::float8
        else coalesce(max(max_dd * usd_factor), 0)::float8
      end as max_dd
    from accounts_scope
  ),
  cashflow as (
    select
      coalesce(sum(scaled) filter (where scaled > 0), 0)::float8 as deposits,
      coalesce(abs(sum(scaled) filter (where scaled < 0)), 0)::float8 as withdrawals,
      coalesce(sum(scaled), 0)::float8 as net
    from (
      select
        case
          when p_account_id is null and a.pnl_denomination = 'cent' then c.amount / 100.0
          else c.amount
        end as scaled
      from public.account_cashflows c
      join public.trading_accounts a on a.id = c.account_id
      where a.user_id = uid
        and (p_account_id is null or c.account_id = p_account_id)
    ) x
  ),
  daily as (
    select
      d.date,
      sum(
        case
          when p_account_id is null and a.pnl_denomination = 'cent' then d.pnl / 100.0
          else d.pnl
        end
      )::float8 as pnl,
      sum(d.r_value)::float8 as r_value,
      sum(d.trades)::int as trades,
      sum(d.wins)::int as wins,
      sum(d.losses)::int as losses
    from public.account_daily_stats d
    join public.trading_accounts a on a.id = d.account_id
    where a.user_id = uid
      and (p_account_id is null or d.account_id = p_account_id)
    group by d.date
    order by d.date
  ),
  -- True chronological trade-by-trade Portfolio Max Drawdown (peak starts at 0, cent accounts scaled to USD).
  portfolio_dd as (
    select coalesce(max(peak - cum), 0)::float8 as max_dd
    from (
      select
        cum,
        greatest(
          0::float8,
          max(cum) over (order by ts, ticket nulls last, id rows unbounded preceding)
        ) as peak
      from (
        select
          coalesce(t.close_time, t.open_time, t.date::timestamptz) as ts,
          t.ticket,
          t.id,
          sum(
            case
              when a.pnl_denomination = 'cent' then coalesce(t.pnl_usd, 0) / 100.0
              else coalesce(t.pnl_usd, 0)
            end
          ) over (
            order by coalesce(t.close_time, t.open_time, t.date::timestamptz), t.ticket nulls last, t.id
            rows unbounded preceding
          )::float8 as cum
        from public.trades t
        left join public.trading_accounts a on a.id = t.account_id and a.user_id = uid
        where p_account_id is null
          and t.user_id = uid
      ) c
    ) p
  ),
  -- The user's trades, read once, with each breakdown's group key.
  trade_keys as materialized (
    select
      coalesce(nullif(trim(t.symbol), ''), 'Other') as symbol_key,
      coalesce(nullif(trim(t.session), ''), 'Other') as session_key,
      case lower(coalesce(nullif(trim(t.direction), ''), ''))
        when 'buy' then 'Long (Buy)'
        when 'long' then 'Long (Buy)'
        when 'sell' then 'Short (Sell)'
        when 'short' then 'Short (Sell)'
        else coalesce(nullif(trim(t.direction), ''), 'Other')
      end as direction_key,
      case lower(coalesce(nullif(trim(t.result), ''), ''))
        when 'win' then 'Winning trades'
        when 'loss' then 'Losing trades'
        when 'be' then 'Break-even trades'
        else coalesce(nullif(trim(t.result), ''), 'Other')
      end as outcome_key,
      lower(coalesce(nullif(trim(t.result), ''), '')) as result_lc,
      t.result as trade_result,
      case
        when p_account_id is null and a.pnl_denomination = 'cent' then coalesce(t.pnl_usd, 0) / 100.0
        else coalesce(t.pnl_usd, 0)
      end as pnl
    from public.trades t
    left join public.trading_accounts a on a.id = t.account_id and a.user_id = uid
    where t.user_id = uid
      and (p_account_id is null or t.account_id = p_account_id)
  ),
  grouped as (
    select
      case
        when grouping(symbol_key) = 0 then 'symbol'
        when grouping(session_key) = 0 then 'session'
        when grouping(direction_key) = 0 then 'direction'
        else 'outcome'
      end as kind,
      coalesce(symbol_key, session_key, direction_key, outcome_key) as name,
      count(*)::int as count,
      coalesce(sum(pnl), 0)::float8 as pnl,
      round((count(*) filter (where trade_result = 'win'))::numeric / nullif(count(*), 0) * 100) as wr,
      case min(result_lc)
        when 'win' then 1
        when 'loss' then 2
        when 'be' then 3
        else 4
      end as outcome_rank
    from trade_keys
    group by grouping sets ((symbol_key), (session_key), (direction_key), (outcome_key))
  ),
  by_symbol as (
    select name, count, pnl, wr from grouped where kind = 'symbol' order by pnl desc limit 24
  ),
  by_session as (
    select name, count, pnl, wr from grouped where kind = 'session' order by pnl desc limit 24
  ),
  by_direction as (
    select name, count, pnl, wr from grouped where kind = 'direction' order by pnl desc limit 24
  ),
  by_outcome as (
    select name, count, pnl, wr from grouped where kind = 'outcome' order by outcome_rank limit 24
  ),
  accounts as (
    select
      id as account_id,
      name,
      color,
      account_type,
      pnl_denomination,
      trade_count,
      wins,
      losses,
      total_pnl
    from accounts_scope
    where trade_count > 0
    order by total_pnl desc
  )
  select jsonb_build_object(
    'stats', coalesce(
      public.journal_stats_json(
        s.total, s.wins, s.losses, s.total_pnl, s.gross_win, s.gross_loss,
        case
          when p_account_id is null and s.losses > 0 and s.gross_loss > 0
            then s.total_pnl / (s.gross_loss / s.losses)
          else s.total_r
        end,
        s.best_streak, s.worst_streak,
        case when p_account_id is null then pd.max_dd else s.max_dd end
      ),
      jsonb_build_object(
        'total', 0, 'wins', 0, 'losses', 0, 'totalPnl', 0, 'wr', 0, 'pf', '—',
        'avgWin', 0, 'avgLoss', 0, 'rrRatio', '—', 'avgR', 0, 'expectancy', 0,
        'bestStreak', 0, 'worstStreak', 0, 'maxDD', 0
      )
    ) || jsonb_build_object(
      'deposits', cf.deposits,
      'withdrawals', cf.withdrawals,
      'netCashflow', cf.net,
      'balance', s.total_pnl + cf.net
    ),
    'daily', coalesce((select jsonb_agg(to_jsonb(d) order by d.date) from daily d), '[]'::jsonb),
    'breakdown', jsonb_build_object(
      'symbol', coalesce((select jsonb_agg(to_jsonb(b)) from by_symbol b), '[]'::jsonb),
      'session', coalesce((select jsonb_agg(to_jsonb(b)) from by_session b), '[]'::jsonb),
      'direction', coalesce((select jsonb_agg(to_jsonb(b)) from by_direction b), '[]'::jsonb),
      'outcome', coalesce((select jsonb_agg(to_jsonb(b)) from by_outcome b), '[]'::jsonb)
    ),
    'accounts', coalesce((select jsonb_agg(to_jsonb(a)) from accounts a), '[]'::jsonb)
  )
  into result
  from stats_agg s
  cross join portfolio_dd pd
  cross join cashflow cf;

  return result;
end;
$function$;

revoke all on function public.refresh_account_trade_stats(uuid[]) from public, anon, authenticated;
grant execute on function public.refresh_account_trade_stats(uuid[]) to service_role;

revoke all on function public.get_my_journal_bundle(uuid) from public, anon;
grant execute on function public.get_my_journal_bundle(uuid) to authenticated, service_role;

-- Backfill every trading account with the corrected MT5 chronological stats
select public.refresh_account_trade_stats(array(select id from public.trading_accounts));

commit;

notify pgrst, 'reload schema';
