-- Require a minimum share token length for get_shared_backtest (parity with account shares).
-- source_html stays: shared strategy pages need the stored breakdown JSON.

create or replace function public.get_shared_backtest(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  bt public.strategy_backtests;
  daily_stats jsonb;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;

  select * into bt
  from public.strategy_backtests
  where share_token = trim(p_token)
    and is_public = true
  limit 1;

  if bt is null then
    return null;
  end if;

  select coalesce(jsonb_agg(d order by date asc), '[]'::jsonb) into daily_stats
  from public.strategy_backtest_daily d
  where d.backtest_id = bt.id;

  return jsonb_build_object(
    'backtest', jsonb_build_object(
      'id', bt.id,
      'name', bt.name,
      'currency', bt.currency,
      'report_symbol', bt.report_symbol,
      'range_from', bt.range_from,
      'range_to', bt.range_to,
      'total_pnl', bt.total_pnl,
      'trade_count', bt.trade_count,
      'wins', bt.wins,
      'losses', bt.losses,
      'be_count', bt.be_count,
      'profit_factor', bt.profit_factor,
      'source_html', bt.source_html,
      'created_at', bt.created_at,
      'published_at', bt.published_at
    ),
    'daily', daily_stats
  );
end;
$$;

notify pgrst, 'reload schema';
