-- Strategy Lab auto-backtest status (EA upload → MT5 Strategy Tester on the bridge).
alter table public.strategy_backtests
  add column if not exists auto_status text,
  add column if not exists auto_error text,
  add column if not exists auto_job_id text,
  add column if not exists ea_storage_path text,
  add column if not exists auto_params jsonb;

comment on column public.strategy_backtests.auto_status is
  'idle|queued|running|done|error — cloud Strategy Tester job state';
comment on column public.strategy_backtests.ea_storage_path is
  'Path inside strategy-eas bucket: {user_id}/{backtest_id}/{filename}';
comment on column public.strategy_backtests.auto_params is
  'JSON: symbol, timeframe, deposit, from_date, to_date, ea_name';

-- Service role (bridge) updates these freely; authenticated users can read their own.
-- Existing RLS on strategy_backtests already scopes select/update to owner.
