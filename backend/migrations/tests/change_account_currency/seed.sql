-- u1 owns "Main" (USD) with three linked trades and one older trade linked only by name.
-- u2 owns "Other" and also has a name-only trade called "Main": never u1's to rescale.
insert into public.trading_accounts (id, user_id, name, pnl_denomination, risk_eligible) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'Main', 'usd', true),
  ('20000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', 'Other', 'usd', null);

insert into public.trades (user_id, account_id, account, date, result, pnl_usd) values
  ('00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'Main', '2026-11-02', 'win', 12.34),
  ('00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'Main', '2026-11-03', 'loss', -5.5),
  ('00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'Main', '2026-11-04', 'be', 0),
  ('00000000-0000-0000-0000-0000000000a1', null, 'Main', '2026-11-01', 'win', 1),
  ('00000000-0000-0000-0000-0000000000b2', null, 'Main', '2026-11-01', 'win', 7),
  ('00000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-0000000000b2', 'Other', '2026-11-01', 'win', 3);
