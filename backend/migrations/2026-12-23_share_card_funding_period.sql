-- Share P&L cards — first funding period fallback (2026-12-23).
--
-- Problem: MT5-synced accounts normally have starting_balance = null and record their
-- initial deposit as an account_cashflows row (e.g. deposited Nov 11, first traded Nov 17).
-- Previously get_my_share_card only checked cashflows strictly before v_from (Nov 1 for a
-- month card), so the opening funding month had v_balance = null (falling back to R +
-- "Add a starting balance to show %"), while the very next month (Dec) saw the Nov deposit
-- and showed %.
--
-- Fix: when a day or month card has no positive balance before v_from (first funding or
-- re-funded period), fall back to positive deposits funded during [v_from, v_to).
-- Later months/days with an existing positive balance_before are completely unchanged, and
-- accounts with no deposits at all still return balance_before = null.

begin;

create or replace function public.get_my_share_card(
  p_kind text,
  p_account_id uuid default null,
  p_date date default null,
  p_trade_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trade public.trades;
  v_acc public.trading_accounts;
  v_account_name text;
  v_from date;
  v_to date; -- exclusive
  v_balance numeric;
  v_flows numeric;
  v_flow_count int;
  v_period_deposits numeric;
  v_avg_loss numeric;
  v_pnl numeric;
  v_r numeric;
  v_count int;
  v_wins int;
  v_out jsonb;
begin
  if v_uid is null then
    raise exception 'sign in to share' using errcode = '42501';
  end if;

  -- Load and check ownership.
  if p_kind = 'position' then
    if p_trade_id is null then
      raise exception 'p_trade_id is required' using errcode = '22023';
    end if;
    select * into v_trade from public.trades where id = p_trade_id;
    if v_trade.id is null or v_trade.user_id is distinct from v_uid then
      raise exception 'trade not found' using errcode = '42501';
    end if;
    if v_trade.account_id is not null then
      select * into v_acc from public.trading_accounts where id = v_trade.account_id;
      if v_acc.id is null or v_acc.user_id is distinct from v_uid then
        raise exception 'account not found' using errcode = '42501';
      end if;
    end if;
    v_account_name := coalesce(v_acc.name, v_trade.account);
  elsif p_kind in ('day', 'month') then
    if p_account_id is null or p_date is null then
      raise exception 'p_account_id and p_date are required' using errcode = '22023';
    end if;
    select * into v_acc from public.trading_accounts where id = p_account_id;
    if v_acc.id is null or v_acc.user_id is distinct from v_uid then
      raise exception 'account not found' using errcode = '42501';
    end if;
    v_account_name := v_acc.name;
    if p_kind = 'day' then
      v_from := p_date;
      v_to := p_date + 1;
    else
      v_from := date_trunc('month', p_date)::date;
      v_to := (date_trunc('month', p_date) + interval '1 month')::date;
    end if;
  else
    raise exception 'unknown card kind %', p_kind using errcode = '22023';
  end if;

  -- Average losing trade (a positive number, null when there is none), as in the journal overview.
  if v_acc.id is not null then
    select nullif(abs(avg(t.pnl_usd) filter (where t.result = 'loss')), 0) into v_avg_loss
    from public.trades t
    where t.account_id = v_acc.id;
  else
    select nullif(abs(avg(t.pnl_usd) filter (where t.result = 'loss')), 0) into v_avg_loss
    from public.trades t
    where t.user_id = v_uid and t.account_id is null;
  end if;

  -- Balance before the trade or period.
  if v_acc.id is not null then
    if p_kind = 'position' and v_trade.close_time is not null then
      select coalesce(sum(c.amount), 0), count(*) into v_flows, v_flow_count
      from public.account_cashflows c
      where c.account_id = v_acc.id and c.occurred_at < v_trade.close_time;
      v_balance := coalesce(v_acc.starting_balance, 0) + v_flows
        + coalesce((select sum(t.pnl_usd) from public.trades t
                    where t.account_id = v_acc.id and t.id <> v_trade.id
                      and ((t.close_time is not null and t.close_time < v_trade.close_time)
                           or (t.close_time is null and t.date < v_trade.date))), 0);
    else
      v_from := coalesce(v_from, v_trade.date);
      select coalesce(sum(c.amount), 0), count(*) into v_flows, v_flow_count
      from public.account_cashflows c
      where c.account_id = v_acc.id and c.date < v_from;
      v_balance := coalesce(v_acc.starting_balance, 0) + v_flows
        + coalesce((select sum(t.pnl_usd) from public.trades t
                    where t.account_id = v_acc.id and t.date < v_from
                      and (v_trade.id is null or t.id <> v_trade.id)), 0);
    end if;
    if (coalesce(v_acc.starting_balance, 0) <= 0 and v_flow_count = 0)
       or v_balance <= 0 then
      v_balance := null;
    end if;

    -- Opening / re-funded period fallback: if there was no balance before the day or month
    -- started, use positive deposits funded during [v_from, v_to) as the capital base.
    if v_balance is null and p_kind in ('day', 'month') then
      select coalesce(sum(c.amount), 0) into v_period_deposits
      from public.account_cashflows c
      where c.account_id = v_acc.id
        and c.date >= v_from
        and c.date < v_to
        and c.amount > 0;
      if v_period_deposits > 0 then
        v_balance := v_period_deposits;
      end if;
    end if;
  end if;

  v_out := jsonb_build_object(
    'kind', p_kind,
    'display_name', (select nullif(trim(pr.display_name), '') from public.profiles pr where pr.id = v_uid),
    'account_name', v_account_name,
    'denomination', case when v_acc.pnl_denomination = 'cent' then 'cent' else 'usd' end,
    'balance_before', v_balance
  );

  if p_kind = 'position' then
    v_pnl := coalesce(v_trade.pnl_usd, 0);
    v_r := case when abs(coalesce(v_trade.r_value, 0)) > 0.01 then v_trade.r_value
                when v_avg_loss is not null then v_pnl / v_avg_loss end;
    return v_out || jsonb_build_object(
      'pnl_usd', v_pnl,
      'pct', case when v_balance is not null then round(v_pnl / v_balance * 100, 4) end,
      'r', round(v_r, 4),
      'symbol', nullif(upper(trim(v_trade.symbol)), ''),
      'direction', nullif(lower(trim(v_trade.direction)), ''),
      'open_time', v_trade.open_time,
      'close_time', v_trade.close_time,
      'entry_price', v_trade.entry_price,
      'exit_price', v_trade.exit_price,
      'trade_date', v_trade.date
    );
  end if;

  select count(*), coalesce(sum(x.pnl_usd), 0),
         case when count(x.eff_r) = count(*) then sum(x.eff_r) end,
         count(*) filter (where x.pnl_usd > 0)
    into v_count, v_pnl, v_r, v_wins
  from (
    select t.pnl_usd,
           case when abs(coalesce(t.r_value, 0)) > 0.01 then t.r_value
                when v_avg_loss is not null then coalesce(t.pnl_usd, 0) / v_avg_loss end as eff_r
    from public.trades t
    where t.account_id = v_acc.id and t.date >= v_from and t.date < v_to
  ) x;

  v_out := v_out || jsonb_build_object(
    'pnl_usd', v_pnl,
    'pct', case when v_balance is not null then round(v_pnl / v_balance * 100, 4) end,
    'r', round(v_r, 4),
    'trade_count', v_count,
    'win_rate', case when v_count > 0 then round(v_wins::numeric / v_count, 4) end
  );

  if p_kind = 'day' then
    return v_out || (
      with ranked as (
        select t.*,
               case when abs(coalesce(t.r_value, 0)) > 0.01 then t.r_value
                    when v_avg_loss is not null then coalesce(t.pnl_usd, 0) / v_avg_loss end as eff_r,
               row_number() over (
                 order by abs(coalesce(t.pnl_usd, 0)) desc, t.close_time nulls last, t.id) as rn
        from public.trades t
        where t.account_id = v_acc.id and t.date = p_date
      )
      select jsonb_build_object(
        'date', p_date,
        'trades', coalesce(jsonb_agg(jsonb_build_object(
            'symbol', nullif(upper(trim(r.symbol)), ''),
            'direction', nullif(lower(trim(r.direction)), ''),
            'pnl_usd', coalesce(r.pnl_usd, 0),
            'pct', case when v_balance is not null then round(coalesce(r.pnl_usd, 0) / v_balance * 100, 4) end,
            'r', round(r.eff_r, 4)
          ) order by r.rn) filter (where r.rn <= 3), '[]'::jsonb),
        'more_count', count(*) filter (where r.rn > 3),
        'more_pnl_usd', coalesce(sum(r.pnl_usd) filter (where r.rn > 3), 0),
        'more_pct', case when v_balance is not null
                         then round(coalesce(sum(r.pnl_usd) filter (where r.rn > 3), 0) / v_balance * 100, 4) end,
        'more_r', case when count(r.eff_r) filter (where r.rn > 3) = count(*) filter (where r.rn > 3)
                       then round(sum(r.eff_r) filter (where r.rn > 3), 4) end
      )
      from ranked r
    );
  end if;

  -- month
  return v_out || (
    with days as (
      select t.date, sum(coalesce(t.pnl_usd, 0)) as pnl
      from public.trades t
      where t.account_id = v_acc.id and t.date >= v_from and t.date < v_to
      group by t.date
    ),
    scale as (
      select coalesce(avg(abs(d.pnl)), 0) * 1.5 as big from days d
    )
    select jsonb_build_object(
      'month', v_from,
      'green_days', count(*) filter (where d.pnl > 0),
      'red_days', count(*) filter (where d.pnl < 0),
      'days', coalesce(jsonb_agg(jsonb_build_object(
          'date', d.date,
          'pnl_usd', d.pnl,
          'level', case
            when d.pnl > 0 then case when d.pnl >= s.big then 2 else 1 end
            when d.pnl < 0 then case when -d.pnl >= s.big then -2 else -1 end
            else 0 end
        ) order by d.date), '[]'::jsonb)
    )
    from days d cross join scale s
  );
end;
$$;

revoke all on function public.get_my_share_card(text, uuid, date, uuid) from public, anon;
grant execute on function public.get_my_share_card(text, uuid, date, uuid) to authenticated;

comment on function public.get_my_share_card(text, uuid, date, uuid) is
  'Share P&L card data (position | day | month) for the caller''s own trade or account.';

commit;
