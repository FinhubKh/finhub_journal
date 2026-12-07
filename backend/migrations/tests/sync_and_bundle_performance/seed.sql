-- Two users; user 1 has a USD and a cent account, user 2 one account (must never leak into user 1).
insert into public.trading_accounts (id, user_id, name, color, account_type, starting_balance, pnl_denomination) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Main USD', '#7c3aed', 'live', 10000, 'usd'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'Cent acct', '#10b981', 'demo', 500000, 'cent'),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b2', 'Other user', null, 'live', 5000, 'usd');

-- 600 deterministic trades with messy symbols / directions / sessions.
insert into public.trades (user_id, account_id, account, source, ticket, date, result, pnl_usd, r_value,
                           symbol, direction, session, open_time, close_time, notes)
select
  a.user_id, a.id, a.name,
  case when g % 3 = 0 then 'manual' else 'api' end,
  g,
  date '2026-01-01' + (g * 7 % 300),
  case when pnl > 0 then 'win' when pnl < 0 then 'loss' else 'be' end,
  pnl,
  case when g % 4 = 0 then 0 else round((pnl / 50.0)::numeric, 2) end,
  (array['XAUUSD', 'EURUSD', ' gbpusd ', '', null, 'US30', 'BTCUSD'])[1 + g % 7],
  (array['buy', 'SELL', 'long', 'short', '', null, 'Buy'])[1 + (g / 3) % 7],
  (array['asian', 'london', 'ny', null])[1 + g % 4],
  timestamptz '2026-01-01 00:00Z' + (g * 37 || ' minutes')::interval,
  timestamptz '2026-01-01 01:00Z' + (g * 37 || ' minutes')::interval,
  case when g % 5 = 0 then 'note ' || g when g % 5 = 1 then '' end
from generate_series(1, 600) g
cross join lateral (
  select (array[
    'a0000000-0000-0000-0000-000000000001',
    'a0000000-0000-0000-0000-000000000002',
    'a0000000-0000-0000-0000-000000000003'])[1 + g % 3]::uuid as aid
) pick
join public.trading_accounts a on a.id = pick.aid
cross join lateral (select ((g * 7919) % 401 - 180)::numeric * 1.25 as pnl) p;

insert into public.account_cashflows (user_id, account_id, ticket, amount, date) values
  ('00000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000001', 1, 10000, '2026-01-01'),
  ('00000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002', 2, 500000, '2026-01-01'),
  ('00000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000001', 3, -250, '2026-03-01');

-- Bundles from the current (baseline) function, to compare after the migration.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
create table public.test_old_bundles as
select k.label, k.account_id,
       (select public.get_my_journal_bundle(k.account_id)) as bundle
from (values
  ('portfolio', null::uuid),
  ('usd', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('cent', 'a0000000-0000-0000-0000-000000000002'::uuid)
) k(label, account_id);
