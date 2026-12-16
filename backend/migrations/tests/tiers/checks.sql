\set u1 '00000000-0000-0000-0000-000000000001'
\set u2 '00000000-0000-0000-0000-000000000002'
\set adm '00000000-0000-0000-0000-0000000000ad'

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

-- As a signed-in user (authenticated role + JWT sub).
set role authenticated;
select set_config('request.jwt.claim.sub', :'u1', false);

select pg_temp.expect(public.my_entitlements() ->> 'plan_key' = 'basic', 'no row = basic');
select pg_temp.expect((public.my_entitlements() -> 'limits' ->> 'accounts')::int = 2, 'basic allows 2 accounts');
select pg_temp.expect((public.my_entitlements() -> 'features' ->> 'terminal')::boolean, 'terminal is on for basic');
select pg_temp.expect(not (public.my_entitlements() ->> 'is_admin')::boolean, 'user is not admin');

insert into public.trading_accounts (user_id, name) values (:'u1', 'a1');
insert into public.trading_accounts (user_id, name) values (:'u1', 'a2');
do $$ begin
  begin
    insert into public.trading_accounts (user_id, name) values ('00000000-0000-0000-0000-000000000001', 'a3');
    raise exception 'FAIL: third account was allowed on basic';
  exception when sqlstate 'P0001' then raise notice 'ok: third account blocked on basic'; end;
end $$;

-- Grandfathered: user 2 keeps 3, cannot add a 4th.
select set_config('request.jwt.claim.sub', :'u2', false);
select pg_temp.expect((select count(*) from public.trading_accounts where user_id = :'u2') = 3, 'existing accounts kept');
do $$ begin
  begin
    insert into public.trading_accounts (user_id, name) values ('00000000-0000-0000-0000-000000000002', 'new');
    raise exception 'FAIL: grandfathered user added an account';
  exception when sqlstate 'P0001' then raise notice 'ok: grandfathered user cannot add more'; end;
end $$;

-- A user cannot change their own plan or read others.
select set_config('request.jwt.claim.sub', :'u1', false);
do $$ begin
  begin perform public.admin_set_user_plan('00000000-0000-0000-0000-000000000001', 'ultra'); raise exception 'FAIL: user set own plan';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user cannot set a plan'; end;
  begin insert into public.subscriptions (user_id, plan_key) values ('00000000-0000-0000-0000-000000000001', 'ultra'); raise exception 'FAIL: user inserted subscription';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user cannot write subscriptions'; end;
  begin perform public.user_plan_key('00000000-0000-0000-0000-000000000002'); raise exception 'FAIL: user_plan_key callable';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user_plan_key not callable'; end;
  begin perform * from public.admin_list_user_plans(); raise exception 'FAIL: user listed plans';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: user cannot list plans'; end;
end $$;

-- Admin sets plans.
select set_config('request.jwt.claim.sub', :'adm', false);
select pg_temp.expect(public.my_entitlements() ->> 'is_admin' = 'true', 'admin flagged');
select pg_temp.expect((public.my_entitlements() -> 'limits' -> 'accounts') = 'null'::jsonb, 'admin has unlimited accounts');
select public.admin_set_user_plan(:'u1', 'pro');
select pg_temp.expect((select plan_key from public.admin_list_user_plans() where user_id = :'u1') = 'pro', 'admin sees pro');
do $$ begin
  begin perform public.admin_set_user_plan('00000000-0000-0000-0000-000000000001', 'gold'); raise exception 'FAIL: unknown plan accepted';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: unknown plan rejected'; end;
end $$;

-- Pro user: 5 accounts, so the third now works.
select set_config('request.jwt.claim.sub', :'u1', false);
select pg_temp.expect(public.my_entitlements() ->> 'plan_key' = 'pro', 'user is pro');
insert into public.trading_accounts (user_id, name) values (:'u1', 'a3');

-- Expired pro falls back to basic; canceled too.
select set_config('request.jwt.claim.sub', :'adm', false);
select public.admin_set_user_plan(:'u1', 'ultra', now() - interval '1 day');
select set_config('request.jwt.claim.sub', :'u1', false);
select pg_temp.expect(public.my_entitlements() ->> 'plan_key' = 'basic', 'expired period = basic');

-- Admin is treated as Ultra: unlimited accounts.
select set_config('request.jwt.claim.sub', :'adm', false);
insert into public.trading_accounts (user_id, name) select :'adm', 'adm' || g from generate_series(1, 7) g;
select pg_temp.expect((select count(*) from public.trading_accounts where user_id = :'adm') = 7, 'admin can add many accounts');

-- A per-user override beats the plan (and is removed with null).
select public.admin_set_user_limits(:'u1', 4, null);
reset role;
select pg_temp.expect((select max_trading_accounts from public.effective_user_limits(:'u1')) = 4, 'override beats plan');
set role authenticated;
select public.admin_set_user_limits(:'u1', null, null);
reset role;

-- Backtests: basic keeps the old default (12); pro gets 25.
select pg_temp.expect((select max_backtests from public.effective_user_limits(:'u2')) = 12, 'basic backtests = 12');
insert into public.subscriptions (user_id, plan_key) values (:'u2', 'pro');
select pg_temp.expect((select max_backtests from public.effective_user_limits(:'u2')) = 25, 'pro backtests = 25');
select pg_temp.expect((select max_trading_accounts from public.effective_user_limits(:'u2')) = 5, 'pro accounts = 5');
delete from public.subscriptions where user_id = :'u2';

-- Plans readable by anon.
set role anon;
select pg_temp.expect((select count(*) from public.plans) = 3, 'anon can read 3 plans');
do $$ begin
  begin perform public.my_entitlements(); raise exception 'FAIL: anon called my_entitlements';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: anon cannot call my_entitlements'; end;
end $$;
reset role;
\echo ALL CHECKS PASSED
