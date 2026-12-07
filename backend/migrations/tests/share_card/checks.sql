-- get_my_share_card checks. Expected numbers come from seed.sql ("Seed numbers" in the plan).
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

-- 1. Month card: balance before the 1st, % and heatmap levels.
do $$
declare
  c jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000001', '2026-11-17');
  levels text;
begin
  assert c->>'kind' = 'month', c::text;
  assert c->>'display_name' = 'Sokha', c::text;
  assert c->>'account_name' = 'Live', c::text;
  assert c->>'denomination' = 'usd', c::text;
  assert c->>'month' = '2026-11-01', c::text;
  assert (c->>'balance_before')::numeric = 1100, c::text;
  assert (c->>'pnl_usd')::numeric = 315, c::text;
  assert (c->>'pct')::numeric = 28.6364, c::text;
  assert (c->>'r')::numeric = 3.0, c::text;
  assert (c->>'trade_count')::int = 9, c::text;
  assert round((c->>'win_rate')::numeric, 4) = 0.5556, c::text;
  assert (c->>'green_days')::int = 3, c::text;
  assert (c->>'red_days')::int = 1, c::text;
  select string_agg((d->>'date') || ':' || (d->>'level'), ',' order by d->>'date') into levels
  from jsonb_array_elements(c->'days') d;
  assert levels = '2026-11-03:1,2026-11-04:2,2026-11-10:1,2026-11-20:-1', levels;
  raise notice 'ok 1: month card';
end $$;

-- 2. Day card: balance before the day, top 3 and the "+N more" totals.
do $$
declare
  c jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000001', '2026-11-10');
  t jsonb := c->'trades';
begin
  assert c->>'kind' = 'day', c::text;
  assert c->>'date' = '2026-11-10', c::text;
  assert (c->>'balance_before')::numeric = 2430, c::text;
  assert (c->>'pnl_usd')::numeric = 45, c::text;
  assert (c->>'pct')::numeric = 1.8519, c::text;
  assert (c->>'trade_count')::int = 5, c::text;
  assert (c->>'win_rate')::numeric = 0.6, c::text;
  assert jsonb_array_length(t) = 3, t::text;
  assert t->0->>'symbol' = 'XAUUSD' and (t->0->>'pnl_usd')::numeric = 40 and t->0->>'direction' = 'buy', t::text;
  assert (t->0->>'pct')::numeric = 1.6461, t::text;
  assert t->1->>'symbol' = 'EURUSD' and (t->1->>'pnl_usd')::numeric = 25 and t->1->>'direction' = 'sell', t::text;
  assert t->2->>'symbol' = 'BTCUSD' and (t->2->>'pnl_usd')::numeric = -15, t::text;
  assert (t->2->>'r')::numeric = -0.3, t::text;
  assert (c->>'more_count')::int = 2, c::text;
  assert (c->>'more_pnl_usd')::numeric = -5, c::text;
  assert (c->>'more_pct')::numeric = -0.2058, c::text;
  assert (c->>'more_r')::numeric = -0.1, c::text;
  raise notice 'ok 2: day card';
end $$;

-- 3. Position card: cash flows by occurred_at, earlier trades by close_time.
do $$
declare
  c jsonb := public.get_my_share_card('position', null, null, '11111111-0000-0000-0000-000000000010');
begin
  assert c->>'kind' = 'position', c::text;
  assert c->>'account_name' = 'Live', c::text;
  assert (c->>'balance_before')::numeric = 2275, c::text;
  assert (c->>'pnl_usd')::numeric = -60, c::text;
  assert (c->>'pct')::numeric = -2.6374, c::text;
  assert (c->>'r')::numeric = -1.2, c::text;
  assert c->>'symbol' = 'XAUUSD' and c->>'direction' = 'sell', c::text;
  assert (c->>'entry_price')::numeric = 2641.2 and (c->>'exit_price')::numeric = 2668.9, c::text;
  assert (c->>'open_time')::timestamptz = '2026-11-20 10:48Z', c::text;
  assert (c->>'close_time')::timestamptz = '2026-11-20 14:00Z', c::text;
  assert c->>'trade_date' = '2026-11-20', c::text;
  raise notice 'ok 3: position card';
end $$;

-- 4. No balance → balance_before and pct are null; R still there. Missing fields come back null.
do $$
declare
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000002', '2026-11-05');
  p jsonb := public.get_my_share_card('position', null, null, '22222222-0000-0000-0000-000000000002');
begin
  assert d->'balance_before' = 'null'::jsonb and d->'pct' = 'null'::jsonb, d::text;
  assert (d->>'r')::numeric = 1.5 and d->>'denomination' = 'cent', d::text;
  assert d->'trades'->0->'pct' = 'null'::jsonb, d::text;
  assert d->'more_pct' = 'null'::jsonb, d::text;
  assert p->'pct' = 'null'::jsonb and (p->>'r')::numeric = 0.5, p::text;
  assert p->'symbol' = 'null'::jsonb and p->'direction' = 'null'::jsonb, p::text;
  assert p->'open_time' = 'null'::jsonb and p->'close_time' = 'null'::jsonb, p::text;
  assert p->'entry_price' = 'null'::jsonb, p::text;
  raise notice 'ok 4: R fallback and missing fields';
end $$;

-- 5. Empty day and empty month.
do $$
declare
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000001', '2026-11-15');
  m jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000001', '2026-12-01');
begin
  assert (d->>'trade_count')::int = 0 and d->'trades' = '[]'::jsonb, d::text;
  assert (d->>'pnl_usd')::numeric = 0 and d->'win_rate' = 'null'::jsonb, d::text;
  assert (d->>'more_count')::int = 0, d::text;
  assert (m->>'trade_count')::int = 0 and m->'days' = '[]'::jsonb, m::text;
  assert (m->>'green_days')::int = 0 and (m->>'red_days')::int = 0, m::text;
  raise notice 'ok 5: empty day and month';
end $$;

-- 6. Another user's account or trade is refused with 42501; bad input with 22023.
do $$
declare
  refused int := 0;
begin
  begin
    perform public.get_my_share_card('day', 'b1000000-0000-0000-0000-000000000001', '2026-11-10');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    perform public.get_my_share_card('position', null, null, '33333333-0000-0000-0000-000000000001');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    perform public.get_my_share_card('year', 'a1000000-0000-0000-0000-000000000001', '2026-11-10');
  exception when invalid_parameter_value then refused := refused + 1;
  end;
  begin
    perform public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000001', null);
  exception when invalid_parameter_value then refused := refused + 1;
  end;
  assert refused = 4, format('only %s of 4 calls were refused', refused);
  raise notice 'ok 6: ownership and input checks';
end $$;

-- 7. Signed out is refused; only authenticated may execute.
do $$
declare
  refused boolean := false;
begin
  perform set_config('request.jwt.claim.sub', '', false);
  begin
    perform public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000001', '2026-11-10');
  exception when insufficient_privilege then refused := true;
  end;
  assert refused, 'signed-out call was not refused';
  assert not has_function_privilege('anon', 'public.get_my_share_card(text, uuid, date, uuid)', 'execute'), 'anon can execute';
  assert not has_function_privilege('public', 'public.get_my_share_card(text, uuid, date, uuid)', 'execute'), 'public can execute';
  assert has_function_privilege('authenticated', 'public.get_my_share_card(text, uuid, date, uuid)', 'execute'), 'authenticated cannot execute';
  raise notice 'ok 7: grants';
end $$;
