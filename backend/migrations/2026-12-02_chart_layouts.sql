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

-- At most 20 drawings per user across all symbols (the app enforces it too; this is the backstop).
create or replace function public.enforce_chart_drawing_limit()
returns trigger
language plpgsql
as $$
declare
  others integer;
  mine integer;
begin
  mine := case when jsonb_typeof(new.layout -> 'drawings') = 'array'
    then jsonb_array_length(new.layout -> 'drawings') else 0 end;
  select coalesce(sum(jsonb_array_length(layout -> 'drawings')), 0) into others
  from public.chart_layouts
  where user_id = new.user_id and symbol <> new.symbol
    and jsonb_typeof(layout -> 'drawings') = 'array';
  if others + mine > 20 then
    raise exception 'Chart drawing limit reached (20 per user)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists chart_layouts_drawing_limit on public.chart_layouts;
create trigger chart_layouts_drawing_limit
  before insert or update on public.chart_layouts
  for each row execute function public.enforce_chart_drawing_limit();
