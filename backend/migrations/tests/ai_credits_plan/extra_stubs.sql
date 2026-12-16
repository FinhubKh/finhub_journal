-- What the tiers migration and the credit-limit migration read, on top of the ai_coach stubs.
create table public.profiles (id uuid primary key, email text, role text not null default 'user');
create function public.is_admin() returns boolean language sql stable security definer as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create table public.strategy_backtests (id uuid primary key default gen_random_uuid(), user_id uuid not null);
create table public.sync_keys (id uuid primary key default gen_random_uuid(), user_id uuid not null);
insert into public.profiles (id, role)
select id, case when id = '00000000-0000-0000-0000-0000000000ad' then 'admin' else 'user' end from auth.users;
insert into auth.users values ('00000000-0000-0000-0000-0000000000ad') on conflict do nothing;
insert into public.profiles values ('00000000-0000-0000-0000-0000000000ad', 'admin@x', 'admin') on conflict do nothing;
