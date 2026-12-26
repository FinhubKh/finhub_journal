-- Multi-account Desk Copy Trading routes and ticket links (Phase 1 / Phase 2 schema)
-- Strict owner-only RLS; master trading passwords are NEVER stored in either table.

begin;

create table if not exists public.copy_routes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  master_account_id uuid not null references public.terminal_accounts (id) on delete cascade,
  copier_account_id uuid not null references public.terminal_accounts (id) on delete cascade,
  enabled boolean not null default true,
  lot_mode text not null default 'multiplier'
    check (lot_mode in ('multiplier', 'fixed', 'equity_ratio')),
  multiplier numeric(10, 4) not null default 1.0 check (multiplier > 0),
  fixed_lot numeric(10, 4) not null default 0.01 check (fixed_lot > 0),
  max_lot numeric(10, 4) not null default 5.0 check (max_lot > 0),
  copy_sl_tp boolean not null default true,
  invert_side boolean not null default false,
  max_slippage_pips numeric(8, 2) not null default 5.0 check (max_slippage_pips >= 0),
  skip_below_min boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint copy_routes_distinct_accounts check (master_account_id <> copier_account_id),
  constraint copy_routes_unique_pair unique (user_id, master_account_id, copier_account_id)
);

create index if not exists idx_copy_routes_user_master
  on public.copy_routes (user_id, master_account_id);

alter table public.copy_routes enable row level security;

drop policy if exists "copy_routes_owner_all" on public.copy_routes;
create policy "copy_routes_owner_all"
  on public.copy_routes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.copy_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  route_id uuid references public.copy_routes (id) on delete set null,
  master_account_id uuid not null references public.terminal_accounts (id) on delete cascade,
  copier_account_id uuid not null references public.terminal_accounts (id) on delete cascade,
  master_ticket bigint not null,
  copier_ticket bigint not null,
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  order_type text not null default 'market',
  master_volume numeric(10, 4) not null,
  copier_volume numeric(10, 4) not null,
  status text not null default 'open' check (status in ('open', 'closed', 'canceled')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_copy_links_user_master_ticket
  on public.copy_links (user_id, master_account_id, master_ticket)
  where status = 'open';

alter table public.copy_links enable row level security;

drop policy if exists "copy_links_owner_all" on public.copy_links;
create policy "copy_links_owner_all"
  on public.copy_links
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

commit;
