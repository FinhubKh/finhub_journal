-- The two live accounts with a partial close counted twice (2026-12-10), and a clean account.
-- Ticket pairs: the stale row (saved under the entry order while the position had one exit)
-- and the same exit saved later under its own exit order.
insert into public.trading_accounts (id, user_id, name, pnl_denomination) values
  ('80f3984c-0b02-4799-8ce2-d7496a991cd5', '00000000-0000-0000-0000-0000000000c1', '5$ Rule', 'cent'),
  ('d4d8cbf6-994a-483b-b9ea-ae2c0488edea', '00000000-0000-0000-0000-0000000000c2', 'Live', 'usd'),
  ('a0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Sync test', 'usd');

insert into public.trades (user_id, account_id, account, source, ticket, symbol, direction,
                           entry_price, exit_price, lot_size, pnl_usd, result, r_value,
                           open_time, close_time, date, created_at) values
  -- 80f3984c: 0.4 lot buy, closed 0.2 at 15:13 (+1079.70) and 0.2 at 19:00 (-9)
  ('00000000-0000-0000-0000-0000000000c1', '80f3984c-0b02-4799-8ce2-d7496a991cd5', '5$ Rule',
   'investor_bridge', 4629366194, 'XAUUSDc', 'buy', 3756.798, 3810.786, 0.2, 1079.70, 'win', 0,
   '2026-12-09T06:28:24Z', '2026-12-09T15:13:58Z', '2026-12-09', '2026-12-09T15:58:17Z'),
  ('00000000-0000-0000-0000-0000000000c1', '80f3984c-0b02-4799-8ce2-d7496a991cd5', '5$ Rule',
   'investor_bridge', 4632934836, 'XAUUSDc', 'buy', 3756.798, 3810.786, 0.2, 1079.70, 'win', 0,
   '2026-12-09T06:28:24Z', '2026-12-09T15:13:58Z', '2026-12-09', '2026-12-09T20:06:19Z'),
  ('00000000-0000-0000-0000-0000000000c1', '80f3984c-0b02-4799-8ce2-d7496a991cd5', '5$ Rule',
   'investor_bridge', 4243379063, 'XAUUSDc', 'buy', 3756.798, 3756.349, 0.2, -9, 'loss', 0,
   '2026-12-09T06:28:24Z', '2026-12-09T19:00:07Z', '2026-12-09', '2026-12-09T20:06:19Z'),
  -- d4d8cbf6: the stale row has an R of 1.93 the newer row lacks
  ('00000000-0000-0000-0000-0000000000c2', 'd4d8cbf6-994a-483b-b9ea-ae2c0488edea', 'Live',
   'investor_bridge', 209225205, 'XAUUSDm', 'sell', 4174.155, 4173.183, 0.1, 9.72, 'win', 1.93,
   '2026-07-03T06:53:28Z', '2026-07-03T06:54:37Z', '2026-07-03', '2026-08-07T04:34:16Z'),
  ('00000000-0000-0000-0000-0000000000c2', 'd4d8cbf6-994a-483b-b9ea-ae2c0488edea', 'Live',
   'investor_bridge', 209225734, 'XAUUSDm', 'sell', 4174.155, 4173.183, 0.1, 9.72, 'win', 0,
   '2026-07-03T06:53:28Z', '2026-07-03T06:54:37Z', '2026-07-03', '2026-10-29T03:01:33Z'),
  ('00000000-0000-0000-0000-0000000000c2', 'd4d8cbf6-994a-483b-b9ea-ae2c0488edea', 'Live',
   'investor_bridge', 209227046, 'XAUUSDm', 'sell', 4174.155, 4171.931, 0.05, 11.12, 'win', 0,
   '2026-07-03T06:53:28Z', '2026-07-03T06:57:57Z', '2026-07-03', '2026-10-29T03:01:33Z');

select public.refresh_account_trade_stats(array[
  '80f3984c-0b02-4799-8ce2-d7496a991cd5'::uuid,
  'd4d8cbf6-994a-483b-b9ea-ae2c0488edea'::uuid,
  'a0000000-0000-0000-0000-0000000000d1'::uuid]);
