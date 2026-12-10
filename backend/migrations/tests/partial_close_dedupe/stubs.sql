-- trade_images and its "manual trades only" trigger, as live on 2026-12-10.
create table public.trade_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  trade_id uuid not null references public.trades (id) on delete cascade,
  storage_path text not null,
  label text not null default 'Other',
  created_at timestamptz default now(),
  unique (trade_id, storage_path)
);

create or replace function public.enforce_manual_trade_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  trade_source text;
begin
  select coalesce(source, 'manual') into trade_source
  from public.trades
  where id = new.trade_id and user_id = new.user_id;
  if trade_source is null then
    raise exception 'Trade not found';
  end if;
  if trade_source <> 'manual' then
    raise exception 'Screenshots are only allowed on manual trades';
  end if;
  return new;
end;
$$;

create trigger trade_images_manual_only before insert or update on public.trade_images
  for each row execute function public.enforce_manual_trade_images();
