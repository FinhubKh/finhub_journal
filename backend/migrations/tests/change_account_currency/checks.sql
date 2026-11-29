-- Checks for backend/migrations/2026-11-29_change_account_currency.sql.
-- Run by run.sh with psql -v ON_ERROR_STOP=1; any failed check raises and stops the script.

-- change_account_currency(account, p_to) as `role`, signed in as `sub` (null: signed out).
create function pg_temp.change_as(role text, sub uuid, account uuid, p_to text) returns int
language plpgsql
as $$
declare out int;
begin
  perform set_config('request.jwt.claim.sub', coalesce(sub::text, ''), true);
  execute format('set local role %I', role);
  out := public.change_account_currency(account, p_to);
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  return out;
end;
$$;

-- Everything the call may change, as one comparable string (read as the table owner).
create function pg_temp.state() returns text
language sql
as $$
  select concat_ws(' | ',
    (select string_agg(a.name || '=' || a.pnl_denomination, ',' order by a.name) from public.trading_accounts a),
    (select string_agg(coalesce(t.account_id::text, 'name:' || t.account) || '/' || t.user_id || ':'
                       || t.pnl_usd || ':' || t.result, ',' order by t.user_id, t.date, t.pnl_usd)
     from public.trades t),
    (select string_agg(s.account_id || ':' || s.total_pnl || ':' || s.trade_count, ',' order by s.account_id)
     from public.account_trade_stats s)
  )
$$;

-- Expects `stmt` to fail with a message containing `needle`, changing nothing.
create function pg_temp.expect_error(stmt text, needle text) returns void
language plpgsql
as $$
declare before text := pg_temp.state();
begin
  begin
    execute stmt;
  exception when others then
    reset role;
    perform set_config('request.jwt.claim.sub', '', true);
    if position(needle in sqlerrm) = 0 then
      raise exception 'expected an error containing "%" from %, got "%"', needle, stmt, sqlerrm;
    end if;
    if pg_temp.state() is distinct from before then
      raise exception 'a failed call changed data: % → %', before, pg_temp.state();
    end if;
    return;
  end;
  raise exception 'expected % to fail with "%"', stmt, needle;
end;
$$;

grant execute on function pg_temp.change_as(text, uuid, uuid, text) to authenticated, anon;

-- Stats start from the seed.
select public.refresh_account_trade_stats(array['20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000b2']::uuid[]);

-- 1. USD → cent: every trade of the account (and its name-only trades) ×100, the currency saved,
--    the stats refreshed, the count returned. Nothing of the other user changes.
do $$
declare n int;
begin
  n := pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
    '20000000-0000-0000-0000-0000000000a1', 'cent');
  if n <> 4 then raise exception 'should adjust 4 trades, got %', n; end if;
  if (select pnl_denomination from public.trading_accounts where name = 'Main') <> 'cent' then
    raise exception 'currency not saved';
  end if;
  if (select array_agg(pnl_usd order by date) from public.trades where user_id = '00000000-0000-0000-0000-0000000000a1')
     is distinct from array[100, 1234, -550, 0]::numeric[] then
    raise exception 'trades not ×100: %', (select array_agg(pnl_usd order by date) from public.trades
      where user_id = '00000000-0000-0000-0000-0000000000a1');
  end if;
  if (select array_agg(result order by date) from public.trades where user_id = '00000000-0000-0000-0000-0000000000a1')
     is distinct from array['win', 'win', 'loss', 'be'] then
    raise exception 'results changed by the rescale';
  end if;
  if (select total_pnl from public.account_trade_stats where account_id = '20000000-0000-0000-0000-0000000000a1') <> 684 then
    raise exception 'stats not refreshed: %', (select total_pnl from public.account_trade_stats
      where account_id = '20000000-0000-0000-0000-0000000000a1');
  end if;
  if (select array_agg(pnl_usd order by pnl_usd) from public.trades where user_id = '00000000-0000-0000-0000-0000000000b2')
     is distinct from array[3, 7]::numeric[]
     or (select pnl_denomination from public.trading_accounts where name = 'Other') <> 'usd' then
    raise exception 'another user''s trades or account changed';
  end if;
  if (select risk_eligible from public.trading_accounts where name = 'Main') is distinct from true then
    raise exception 'the risk columns must keep their value';
  end if;
end $$;

-- 2. Calling again with the current currency changes nothing and adjusts 0.
do $$
declare
  before text := pg_temp.state();
  n int;
begin
  n := pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
    '20000000-0000-0000-0000-0000000000a1', 'cent');
  if n <> 0 or pg_temp.state() is distinct from before then
    raise exception 'same currency should be a no-op, got % and % → %', n, before, pg_temp.state();
  end if;
end $$;

-- 3. cent → USD brings everything back.
do $$
declare n int;
begin
  n := pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
    '20000000-0000-0000-0000-0000000000a1', 'usd');
  if n <> 4 then raise exception 'should adjust 4 trades back, got %', n; end if;
  if (select array_agg(pnl_usd order by date) from public.trades where user_id = '00000000-0000-0000-0000-0000000000a1')
     is distinct from array[1, 12.34, -5.5, 0]::numeric[]
     or (select pnl_denomination from public.trading_accounts where name = 'Main') <> 'usd'
     or (select total_pnl from public.account_trade_stats where account_id = '20000000-0000-0000-0000-0000000000a1') <> 6.84 then
    raise exception 'cent → usd did not restore the account: %', pg_temp.state();
  end if;
end $$;

-- 4. Rejected, changing nothing: another user's account, an unknown account, signed out,
--    an invalid currency.
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000b2',
  '20000000-0000-0000-0000-0000000000a1', 'cent')$$, 'account not found');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000ff', 'cent')$$, 'account not found');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', null,
  '20000000-0000-0000-0000-0000000000a1', 'cent')$$, 'not authenticated');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', 'eur')$$, 'invalid denomination');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', 'CENT')$$, 'invalid denomination');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', null)$$, 'invalid denomination');
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', '')$$, 'invalid denomination');
-- anon has no execute privilege at all.
select pg_temp.expect_error($$select pg_temp.change_as('anon', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', 'cent')$$, 'permission denied');

-- 5. Atomic: when saving the currency fails, the trades keep their amounts.
create function pg_temp.fail_currency_save() returns trigger
language plpgsql
as $$
begin
  if new.pnl_denomination is distinct from old.pnl_denomination then
    raise exception 'simulated currency save failure';
  end if;
  return new;
end;
$$;
create trigger harness_fail_currency_save
  before update on public.trading_accounts
  for each row execute function pg_temp.fail_currency_save();
select pg_temp.expect_error($$select pg_temp.change_as('authenticated', '00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-0000000000a1', 'cent')$$, 'simulated currency save failure');
drop trigger harness_fail_currency_save on public.trading_accounts;

-- 6. Function security and grants.
do $$
declare fn regprocedure := 'public.change_account_currency(uuid, text)'::regprocedure;
begin
  if not (select prosecdef from pg_proc where oid = fn) then
    raise exception 'change_account_currency should be security definer (with its owner check)';
  end if;
  if (select proconfig from pg_proc where oid = fn) is distinct from array['search_path=""'] then
    raise exception 'change_account_currency should set search_path to empty, got %',
      (select proconfig from pg_proc where oid = fn);
  end if;
  if (select prorettype from pg_proc where oid = fn) <> 'integer'::regtype then
    raise exception 'change_account_currency should return integer';
  end if;
  if not has_function_privilege('authenticated', fn, 'execute')
     or has_function_privilege('anon', fn, 'execute')
     or has_function_privilege('service_role', fn, 'execute')
     or exists (select 1 from aclexplode((select proacl from pg_proc where oid = fn)) x where x.grantee = 0) then
    raise exception 'only authenticated may execute change_account_currency: %',
      (select proacl from pg_proc where oid = fn);
  end if;
end $$;

select 'all migration checks passed' as result;
