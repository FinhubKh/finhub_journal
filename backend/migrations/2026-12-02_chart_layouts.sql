-- Chart drawings: one row per user and symbol (drawings are stored by time + price, so they show
-- on every timeframe). Owner-only. Idempotent.

create table if not exists public.chart_layouts (
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  layout jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, symbol)
);

alter table public.chart_layouts enable row level security;

drop policy if exists "Users read own chart layouts" on public.chart_layouts;
create policy "Users read own chart layouts" on public.chart_layouts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users insert own chart layouts" on public.chart_layouts;
create policy "Users insert own chart layouts" on public.chart_layouts
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users update own chart layouts" on public.chart_layouts;
create policy "Users update own chart layouts" on public.chart_layouts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Users delete own chart layouts" on public.chart_layouts;
create policy "Users delete own chart layouts" on public.chart_layouts
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.chart_layouts to authenticated;
