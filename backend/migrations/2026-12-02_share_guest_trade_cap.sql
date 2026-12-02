-- Cap anonymous share viewers at 3 trades (matches UI teaser).
-- Authenticated callers keep the existing 1..1000 window.
-- Also restore daily/stats + risk fields lost in earlier overwrites.

create or replace function public.get_published_trading_account(
  p_token text,
  p_limit integer default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  acc public.trading_accounts;
  owner_name text;
  trade_rows jsonb;
  daily_rows jsonb;
  stats_row public.account_trade_stats;
  total_count int;
  requested int := greatest(1, least(coalesce(nullif(p_limit, 0), 500), 1000));
  lim int;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;

  -- Guests (anon JWT / no uid) cannot bypass the 3-trade teaser via p_limit.
  if auth.uid() is null then
    lim := least(requested, 3);
  else
    lim := requested;
  end if;

  select * into acc
  from public.trading_accounts
  where share_token = trim(p_token)
    and is_public = true
  limit 1;

  if acc.id is null then
    return null;
  end if;

  select coalesce(nullif(trim(p.display_name), ''), 'Trader')
  into owner_name
  from public.profiles p
  where p.id = acc.user_id;

  select * into stats_row
  from public.account_trade_stats s
  where s.account_id = acc.id;

  total_count := coalesce(stats_row.trade_count, 0);
  if stats_row.account_id is null then
    select count(*)::int into total_count
    from public.trades t
    where t.account_id = acc.id;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', d.date,
        'pnl', d.pnl,
        'r_value', d.r_value,
        'trades', d.trades,
        'wins', d.wins,
        'losses', d.losses
      )
      order by d.date
    ),
    '[]'::jsonb
  )
  into daily_rows
  from public.account_daily_stats d
  where d.account_id = acc.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', x.id,
        'date', x.date,
        'symbol', x.symbol,
        'direction', x.direction,
        'result', x.result,
        'pnl_usd', x.pnl_usd,
        'r_value', x.r_value,
        'session', x.session,
        'model', x.model,
        'account_id', x.account_id,
        'created_at', x.created_at
      )
      order by x.date desc, x.created_at desc
    ),
    '[]'::jsonb
  )
  into trade_rows
  from (
    select t.*
    from public.trades t
    where t.account_id = acc.id
    order by t.date desc, t.created_at desc
    limit lim
  ) x;

  return jsonb_build_object(
    'account', jsonb_build_object(
      'id', acc.id,
      'name', acc.name,
      'slug', acc.slug,
      'account_type', acc.account_type,
      'broker', acc.broker,
      'color', acc.color,
      'pnl_denomination', acc.pnl_denomination,
      'starting_balance', acc.starting_balance,
      'share_token', acc.share_token,
      'published_at', acc.published_at,
      'created_at', acc.created_at,
      'risk_track', acc.risk_track,
      'risk_eligible', acc.risk_eligible
    ),
    'owner', jsonb_build_object(
      'display_name', coalesce(owner_name, 'Trader')
    ),
    'stats', case
      when stats_row.account_id is null then null
      else public.journal_stats_json(
        stats_row.trade_count,
        stats_row.wins,
        stats_row.losses,
        stats_row.total_pnl,
        stats_row.gross_win,
        stats_row.gross_loss,
        stats_row.total_r,
        stats_row.best_streak,
        stats_row.worst_streak,
        stats_row.max_dd
      )
    end,
    'daily', coalesce(daily_rows, '[]'::jsonb),
    'trades', trade_rows,
    'trade_count', coalesce(total_count, 0),
    'trades_returned', jsonb_array_length(trade_rows),
    'trades_capped', coalesce(total_count, 0) > lim
  );
end;
$function$;

revoke all on function public.get_published_trading_account(text, integer) from public, anon;
grant execute on function public.get_published_trading_account(text, integer) to anon, authenticated;

notify pgrst, 'reload schema';
