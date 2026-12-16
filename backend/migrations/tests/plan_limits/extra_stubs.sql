-- On top of the tiers stubs: the real chart_layouts table and a minimal trade_images table.
create table public.trade_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  trade_id uuid not null default gen_random_uuid(),
  storage_path text not null default gen_random_uuid()::text
);
