-- ============================================================
-- Finhub Desk — Live Trading Terminal execution audit log
-- Records every order placement, SL/TP modify, partial/full close,
-- and pending-order cancellation sent through the MT5 trade bridge.
-- Master trading passwords are NEVER stored anywhere in the database.
-- ============================================================

create table if not exists public.trade_executions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  account_id      uuid not null references public.trading_accounts (id) on delete cascade,
  client_order_id text not null,
  action          text not null check (action in (
                    'place_order', 'modify_position', 'close_position',
                    'modify_order', 'cancel_order'
                  )),
  symbol          text not null,
  broker_symbol   text,
  side            text check (side is null or side in ('buy', 'sell')),
  order_type      text check (order_type is null or order_type in (
                    'market', 'buy_limit', 'sell_limit', 'buy_stop', 'sell_stop'
                  )),
  volume          numeric(12, 4),
  requested_price numeric(18, 8),
  filled_price    numeric(18, 8),
  sl              numeric(18, 8),
  tp              numeric(18, 8),
  mt5_ticket      bigint,
  mt5_retcode     integer,
  status          text not null check (status in ('filled', 'placed', 'modified', 'closed', 'canceled', 'rejected', 'error')),
  error           text,
  setup_tag       text,
  pre_trade_note  text,
  created_at      timestamptz not null default now()
);

create unique index if not exists trade_executions_user_client_order_uidx
  on public.trade_executions (user_id, client_order_id);

create index if not exists trade_executions_account_created_idx
  on public.trade_executions (account_id, created_at desc);

alter table public.trade_executions enable row level security;

drop policy if exists "Users read own trade executions" on public.trade_executions;
create policy "Users read own trade executions"
  on public.trade_executions
  for select
  to authenticated
  using (user_id = auth.uid());

revoke all on public.trade_executions from anon, authenticated;
grant select on public.trade_executions to authenticated;
grant all on public.trade_executions to service_role;
