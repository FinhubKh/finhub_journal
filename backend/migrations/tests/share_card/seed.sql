-- Numbers are chosen so every expected value in checks.sql can be worked out by hand
-- (see "Seed numbers" in the plan).
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'Sokha'),
  ('00000000-0000-0000-0000-0000000000b2', 'Other');

insert into public.trading_accounts (id, user_id, name, starting_balance, is_default, pnl_denomination) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Live', 1000, true, 'usd'),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'Manual', null, false, 'cent'),
  ('b1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'Other', 500, true, 'usd');

insert into public.account_cashflows (user_id, account_id, amount, occurred_at, date) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 1000, '2026-11-01 10:00Z', '2026-11-01'),
  ('00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', -200, '2026-11-20 12:00Z', '2026-11-20');

-- A1 "Live": close time is the trade date at 15:00Z unless set below.
insert into public.trades (id, user_id, account_id, account, date, pnl_usd, r_value, symbol, direction, close_time)
select v.id::uuid, '00000000-0000-0000-0000-0000000000a1', 'a1000000-0000-0000-0000-000000000001', 'Live',
       v.d::date, v.pnl, v.r, v.sym, v.dir, (v.d || ' 15:00Z')::timestamptz
from (values
  ('11111111-0000-0000-0000-000000000001', '2026-10-30', 100, 1.0, 'XAUUSD', 'buy'),
  ('11111111-0000-0000-0000-000000000002', '2026-11-03', 50, 0.5, 'XAUUSD', 'buy'),
  ('11111111-0000-0000-0000-000000000003', '2026-11-03', -20, -0.2, 'EURUSD', 'sell'),
  ('11111111-0000-0000-0000-000000000004', '2026-11-04', 300, 3.0, 'XAUUSD', 'buy'),
  ('11111111-0000-0000-0000-000000000005', '2026-11-10', 40, 0.8, 'XAUUSD', 'buy'),
  ('11111111-0000-0000-0000-000000000006', '2026-11-10', -10, -0.2, 'GBPJPY', 'buy'),
  ('11111111-0000-0000-0000-000000000007', '2026-11-10', 25, 0.5, 'EURUSD', 'sell'),
  ('11111111-0000-0000-0000-000000000008', '2026-11-10', 5, 0.1, 'US30', 'buy'),
  ('11111111-0000-0000-0000-000000000009', '2026-11-10', -15, -0.3, 'BTCUSD', 'sell')
) v(id, d, pnl, r, sym, dir);

-- The position-card trade: closes after the 12:00Z withdrawal on the same day.
insert into public.trades (id, user_id, account_id, account, date, pnl_usd, r_value, symbol, direction,
                           entry_price, exit_price, open_time, close_time) values
  ('11111111-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000000a1',
   'a1000000-0000-0000-0000-000000000001', 'Live', '2026-11-20', -60, -1.2, 'XAUUSD', 'sell',
   2641.2, 2668.9, '2026-11-20 10:48Z', '2026-11-20 14:00Z');

-- A2 "Manual": no balance at all, so cards fall back to R.
insert into public.trades (id, user_id, account_id, account, date, pnl_usd, r_value, symbol, direction) values
  ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
   'a1000000-0000-0000-0000-000000000002', 'Manual', '2026-11-05', 30, 1.5, 'EURUSD', 'buy'),
  ('22222222-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1',
   'a1000000-0000-0000-0000-000000000002', 'Manual', '2026-11-06', 10, 0.5, null, null);

-- User B: must never be readable by user A.
insert into public.trades (id, user_id, account_id, account, date, pnl_usd, r_value, symbol, direction, close_time) values
  ('33333333-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2',
   'b1000000-0000-0000-0000-000000000001', 'Other', '2026-11-10', 99, 1, 'XAUUSD', 'buy', '2026-11-10 15:00Z');
