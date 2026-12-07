-- Sync and dashboard performance.
--
-- 1. ingest_synced_trades(account, rows): one statement saves a whole sync (bridge or EA) and
--    the account's stats are rebuilt once, only when a row actually changed. Before, each
--    PostgREST upsert chunk (200 rows, sent twice: without R, then with R) fired both the
--    INSERT and the UPDATE statement trigger, and each fire rebuilt the account's stats in full.
--    The trigger now skips while finhubkh.defer_trade_stats is on (transaction-local, set only
--    by ingest_synced_trades), and ingest_synced_trades refreshes once itself.
-- 2. get_my_journal_bundle reads the user's trades once for all four breakdowns (one
--    GROUPING SETS pass) instead of four full scans. Output is unchanged.
-- 3. get_my_journal_version: a cheap fingerprint the apps check before re-downloading the bundle.
-- 4. Indexes for the "trades without notes" count and the best / worst trade lookups.
--
-- Re-runnable. Test: sh backend/migrations/tests/sync_and_bundle_performance/run.sh

-- ── 1a. Statement trigger: skip while a sync ingest defers the refresh ──
create or replace function public.trg_refresh_account_trade_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ids uuid[];
begin
  -- ingest_synced_trades sets this for its own transaction and refreshes once at the end.
  if current_setting('finhubkh.defer_trade_stats', true) = 'on' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    select array_agg(distinct account_id) into ids from new_rows where account_id is not null;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct account_id) into ids from old_rows where account_id is not null;
  else
    select array_agg(distinct account_id) into ids from (
      select account_id from new_rows where account_id is not null
      union
      select account_id from old_rows where account_id is not null
    ) u;
  end if;

  perform public.refresh_account_trade_stats(ids);
  return null;
end;
$$;

-- ── 1b. One-statement sync ingest ──
-- p_rows: the same row objects the sync paths used to POST to /rest/v1/trades
-- (ticket, source, symbol, direction, entry_price, exit_price, lot_size, pnl_usd, result,
-- session?, open_time, close_time, date, r_value?). user_id, account_id and the account label
-- always come from trading_accounts, never from the payload.
-- Kept from the PostgREST path: an r_value of 0 / missing never overwrites a stored R, and a
-- stored session is kept (the fill-session trigger derives one for new rows).
-- Rows that would not change anything are skipped, and the stats are rebuilt only if a row was
-- written.
create or replace function public.ingest_synced_trades(p_account_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acc record;
  n_received int;
  n_written int := 0;
begin
  if p_account_id is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_account_id and a p_rows array are required' using errcode = '22023';
  end if;

  select a.id, a.user_id, a.name into acc
  from public.trading_accounts a
  where a.id = p_account_id;
  if not found then
    raise exception 'Trading account not found' using errcode = 'P0002';
  end if;

  n_received := jsonb_array_length(p_rows);
  if n_received = 0 then
    return jsonb_build_object('received', 0, 'written', 0);
  end if;

  perform set_config('finhubkh.defer_trade_stats', 'on', true);

  insert into public.trades as t (
    user_id, account_id, account, source, ticket, symbol, direction,
    entry_price, exit_price, lot_size, pnl_usd, result, session,
    open_time, close_time, date, r_value
  )
  select distinct on (r.ticket)
    acc.user_id, acc.id, acc.name, r.source, r.ticket, r.symbol, r.direction,
    r.entry_price, r.exit_price, r.lot_size, coalesce(r.pnl_usd, 0), r.result, r.session,
    r.open_time, r.close_time, r.date, coalesce(r.r_value, 0)
  from jsonb_array_elements(p_rows) with ordinality as e(doc, ord)
  cross join lateral jsonb_populate_record(null::public.trades, e.doc) as r
  where r.ticket is not null
  -- A ticket sent twice in one payload keeps its last copy (ON CONFLICT cannot touch a row twice).
  order by r.ticket, e.ord desc
  on conflict (account_id, ticket) do update set
    user_id = excluded.user_id,
    account = excluded.account,
    source = excluded.source,
    symbol = excluded.symbol,
    direction = excluded.direction,
    entry_price = excluded.entry_price,
    exit_price = excluded.exit_price,
    lot_size = excluded.lot_size,
    pnl_usd = excluded.pnl_usd,
    result = excluded.result,
    session = coalesce(t.session, excluded.session),
    open_time = excluded.open_time,
    close_time = excluded.close_time,
    date = excluded.date,
    r_value = case
      when abs(coalesce(excluded.r_value, 0)) > 0.01 then excluded.r_value
      else t.r_value
    end
  where (
    t.user_id, t.account, t.source, t.symbol, t.direction, t.entry_price, t.exit_price,
    t.lot_size, t.pnl_usd, t.result, t.open_time, t.close_time, t.date, t.session, t.r_value
  ) is distinct from (
    excluded.user_id, excluded.account, excluded.source, excluded.symbol, excluded.direction,
    excluded.entry_price, excluded.exit_price, excluded.lot_size, excluded.pnl_usd,
    excluded.result, excluded.open_time, excluded.close_time, excluded.date,
    coalesce(t.session, excluded.session),
    case when abs(coalesce(excluded.r_value, 0)) > 0.01 then excluded.r_value else t.r_value end
  );

  get diagnostics n_written = row_count;

  perform set_config('finhubkh.defer_trade_stats', 'off', true);

  if n_written > 0 then
    perform public.refresh_account_trade_stats(array[acc.id]);
  end if;

  return jsonb_build_object('received', n_received, 'written', n_written);
end;
$$;

revoke all on function public.ingest_synced_trades(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_synced_trades(uuid, jsonb) to service_role;

-- ── 2. Journal bundle: one pass over trades for all four breakdowns ──
create or replace function public.get_my_journal_bundle(p_account_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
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
  portfolio_dd as (
    select coalesce(max(peak - cum), 0)::float8 as max_dd
    from (
      select
        cum,
        max(cum) over (order by date rows unbounded preceding) as peak
      from (
        select date, sum(pnl) over (order by date rows unbounded preceding) as cum
        from daily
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
        s.total, s.wins, s.losses, s.total_pnl, s.gross_win, s.gross_loss, s.total_r,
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
$$;

revoke all on function public.get_my_journal_bundle(uuid) from public, anon;
grant execute on function public.get_my_journal_bundle(uuid) to authenticated;

-- ── 3. Cheap "did anything change?" fingerprint for background refreshes ──
-- Changes whenever the bundle, the trade list or the sync status could have changed:
-- trade writes (they bump account_trade_stats.updated_at through the stats refresh),
-- cash flows, account settings, and investor / EA sync status.
create or replace function public.get_my_journal_version(p_account_id uuid default null)
returns text
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  uid uuid := auth.uid();
  v text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select md5(concat_ws('|',
    (select max(s.updated_at)::text
       from public.account_trade_stats s
       join public.trading_accounts a on a.id = s.account_id
      where a.user_id = uid
        and (p_account_id is null or a.id = p_account_id)),
    (select count(*)::text || ':' || coalesce(max(c.created_at)::text, '')
       from public.account_cashflows c
      where c.user_id = uid
        and (p_account_id is null or c.account_id = p_account_id)),
    (select count(*)::text || ':' || coalesce(md5(string_agg(
         concat_ws(',', a.id, a.name, a.color, a.account_type, a.pnl_denomination, a.starting_balance),
         ';' order by a.id)), '')
       from public.trading_accounts a
      where a.user_id = uid),
    (select coalesce(max(ic.updated_at)::text, '') || ':' || coalesce(max(ic.last_synced_at)::text, '')
            || ':' || coalesce(md5(string_agg(
                 concat_ws(',', ic.trading_account_id, ic.sync_stage, ic.last_sync_error),
                 ';' order by ic.trading_account_id)), '')
       from public.investor_credentials ic
      where ic.user_id = uid),
    (select coalesce(max(k.last_synced_at)::text, '')
       from public.sync_keys k
      where k.user_id = uid)
  )) into v;

  return v;
end;
$$;

revoke all on function public.get_my_journal_version(uuid) from public, anon;
grant execute on function public.get_my_journal_version(uuid) to authenticated;

-- ── 4. Indexes ──
-- "Trades without notes" badge: count(*) where source = 'api' and notes is empty.
create index if not exists trades_unannotated_api_idx
  on public.trades (user_id, account_id)
  where source = 'api' and (notes is null or notes = '');

-- Best / worst trade: order by pnl_usd with a limit (the client filters out null P&L and
-- orders desc nulls first / asc nulls last, which these indexes serve in either direction).
create index if not exists trades_user_pnl_idx on public.trades (user_id, pnl_usd);
create index if not exists trades_account_pnl_idx on public.trades (account_id, pnl_usd);
