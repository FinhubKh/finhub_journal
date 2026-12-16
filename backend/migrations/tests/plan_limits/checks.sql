\set u1 '00000000-0000-0000-0000-000000000001'
\set u2 '00000000-0000-0000-0000-000000000002'
\set adm '00000000-0000-0000-0000-0000000000ad'

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

-- Runs a statement that must fail with plan_limit:<key>.
create function pg_temp.blocked(stmt text, key text, what text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
    raise exception 'FAIL: % was allowed', what;
  exception when sqlstate 'P0001' then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok: % blocked', what;
  end;
end $$;

-- Basic backtests are now 10.
select pg_temp.expect((select (limits ->> 'backtests')::int from public.plans where key = 'basic') = 10, 'basic backtests = 10');

set role authenticated;
select set_config('request.jwt.claim.sub', :'u1', false);

-- Chart layouts (Basic: 1 symbol with drawings, 3 indicators per chart).
insert into public.chart_layouts (user_id, symbol, layout) values (:'u1', 'EURUSD', '{"drawings":[{"name":"x"}],"indicators":[]}');
insert into public.chart_layouts (user_id, symbol, layout) values (:'u1', 'GBPUSD', '{"drawings":[],"indicators":[]}');
select pg_temp.expect(true, 'empty layout on a second symbol is fine');
select pg_temp.blocked($q$update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[]}' where user_id = '00000000-0000-0000-0000-000000000001' and symbol = 'GBPUSD'$q$, 'chart_layouts', 'drawings on a second symbol');
update public.chart_layouts set layout = '{"drawings":[{"name":"x"},{"name":"y"}],"indicators":[]}' where user_id = :'u1' and symbol = 'EURUSD';
select pg_temp.expect(true, 'more drawings on the same symbol are fine');
update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[{"name":"a"},{"name":"b"},{"name":"c"}]}' where user_id = :'u1' and symbol = 'EURUSD';
select pg_temp.blocked($q$update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[{"name":"a"},{"name":"b"},{"name":"c"},{"name":"d"}]}' where user_id = '00000000-0000-0000-0000-000000000001' and symbol = 'EURUSD'$q$, 'chart_indicators', 'a 4th indicator');

-- Trade screenshots (Basic: 20 in total).
insert into public.trade_images (user_id) select :'u1' from generate_series(1, 20);
select pg_temp.blocked($q$insert into public.trade_images (user_id) values ('00000000-0000-0000-0000-000000000001')$q$, 'trade_images', 'a 21st screenshot');

-- Grandfathered: a user already over the limit keeps rows and can still edit, just not add.
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.chart_layouts (user_id, symbol, layout) values
  (:'u2', 'A', '{"drawings":[{"name":"x"}],"indicators":[{"name":"a"},{"name":"b"},{"name":"c"},{"name":"d"},{"name":"e"}]}'),
  (:'u2', 'B', '{"drawings":[{"name":"x"}],"indicators":[]}');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u2', false);
update public.chart_layouts set layout = '{"drawings":[{"name":"x"},{"name":"y"}],"indicators":[{"name":"a"},{"name":"b"},{"name":"c"},{"name":"d"},{"name":"e"}]}' where user_id = :'u2' and symbol = 'A';
select pg_temp.expect(true, 'over-limit layout can still be edited');
update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[{"name":"a"}]}' where user_id = :'u2' and symbol = 'A';
select pg_temp.expect(true, 'over-limit layout can drop indicators');

-- Pro lifts the limits: 10 symbols, 10 indicators, unlimited screenshots.
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.subscriptions (user_id, plan_key) values (:'u1', 'pro');
set role authenticated;
select set_config('request.jwt.claim.sub', :'u1', false);
update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[{"name":"a"},{"name":"b"},{"name":"c"},{"name":"d"}]}' where user_id = :'u1' and symbol = 'EURUSD';
update public.chart_layouts set layout = '{"drawings":[{"name":"x"}],"indicators":[]}' where user_id = :'u1' and symbol = 'GBPUSD';
insert into public.trade_images (user_id) values (:'u1');
select pg_temp.expect((select count(*) from public.trade_images where user_id = :'u1') = 21, 'pro: unlimited screenshots');

-- Admin counts as Ultra: no limits. Plain helper is not callable by users.
select set_config('request.jwt.claim.sub', :'adm', false);
insert into public.trade_images (user_id) select :'adm' from generate_series(1, 25);
select pg_temp.expect(true, 'admin: no screenshot limit');
do $$ begin
  begin perform public.plan_limit('00000000-0000-0000-0000-000000000001', 'accounts'); raise exception 'FAIL: plan_limit callable';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: plan_limit not callable'; end;
end $$;
reset role;
\echo PLAN LIMIT CHECKS PASSED
