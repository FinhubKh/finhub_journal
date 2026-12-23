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

-- Checks 8+ (review additions). Check 7 signed the caller out, so sign user A in again.
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
end $$;

-- 8. Earlier P&L alone is never a balance: "Late deposit" has no starting balance and its only
--    cash flow (5000, Nov 25) comes after the trades, so before them the balance is unknown.
--    Day Nov 2: cash flows dated before Nov 2 = none (count 0), starting balance null -> null.
--    Position (+20, closes Nov 2 15:00Z): cash flows before that = none -> null.
--    After the deposit it is known: day Nov 26 = 0 + 5000 + (5 + 20) = 5025.
do $$
declare
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000003', '2026-11-02');
  p jsonb := public.get_my_share_card('position', null, null, '66666666-0000-0000-0000-000000000002');
  l jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000003', '2026-11-26');
begin
  assert (d->>'pnl_usd')::numeric = 20 and (d->>'r')::numeric = 0.4, d::text;
  assert d->'balance_before' = 'null'::jsonb and d->'pct' = 'null'::jsonb, d::text;
  assert d->'trades'->0->'pct' = 'null'::jsonb, d::text;
  assert (p->>'pnl_usd')::numeric = 20, p::text;
  assert p->'balance_before' = 'null'::jsonb and p->'pct' = 'null'::jsonb, p::text;
  assert (l->>'balance_before')::numeric = 5025, l::text;
  raise notice 'ok 8: earlier P&L alone is not a balance';
end $$;

-- 9. Legacy trade without an account: name from the trade, usd, no balance.
do $$
declare
  p jsonb := public.get_my_share_card('position', null, null, '44444444-0000-0000-0000-000000000001');
begin
  assert p->>'account_name' = 'Old' and p->>'denomination' = 'usd', p::text;
  assert p->'balance_before' = 'null'::jsonb and p->'pct' = 'null'::jsonb, p::text;
  assert (p->>'pnl_usd')::numeric = 12 and (p->>'r')::numeric = 0.4, p::text;
  assert p->>'symbol' = 'EURUSD' and p->>'trade_date' = '2026-11-07', p::text;
  raise notice 'ok 9: legacy trade without an account';
end $$;

-- 10. Position without a close time (everything by date). "NoClose", +50 on Nov 3:
--     balance_before = 1000 (start) + 500 (cash flow Nov 1) + 100 (trade Nov 1) = 1600
--     pct = 50 / 1600 * 100 = 3.1250
do $$
declare
  p jsonb := public.get_my_share_card('position', null, null, '55555555-0000-0000-0000-000000000002');
begin
  assert p->>'account_name' = 'NoClose', p::text;
  assert (p->>'balance_before')::numeric = 1600, p::text;
  assert (p->>'pct')::numeric = 3.125, p::text;
  assert p->'close_time' = 'null'::jsonb, p::text;
  raise notice 'ok 10: position without a close time';
end $$;

-- 11. Position with a close time still counts earlier trades that have none (by date).
--     "NoClose", +10 closing Nov 5 15:00Z:
--     cash flows with occurred_at before that: 500
--     other trades: Nov 1 (+100) and Nov 3 (+50) have no close time and a date before Nov 5 -> 150
--     balance_before = 1000 + 500 + 150 = 1650
--     pct = 10 / 1650 * 100 = 0.60606... -> 0.6061
do $$
declare
  p jsonb := public.get_my_share_card('position', null, null, '55555555-0000-0000-0000-000000000003');
begin
  assert (p->>'balance_before')::numeric = 1650, p::text;
  assert (p->>'pct')::numeric = 0.6061, p::text;
  raise notice 'ok 11: close-time position counts trades without a close time';
end $$;

-- 12. A balance of zero or less is unknown. "Blown": 100 (start) - 150 (trade Nov 1) = -50 before
--     Nov 2, so the +10 on Nov 2 has no balance and no %, but its P&L and R are still there.
do $$
declare
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000005', '2026-11-02');
begin
  assert d->'balance_before' = 'null'::jsonb and d->'pct' = 'null'::jsonb, d::text;
  assert d->'trades'->0->'pct' = 'null'::jsonb and d->'more_pct' = 'null'::jsonb, d::text;
  assert (d->>'pnl_usd')::numeric = 10 and (d->>'r')::numeric = 0.1, d::text;
  raise notice 'ok 12: balance <= 0 is unknown';
end $$;

-- 13. Top 3 tie-break follows close_time (earlier first), also at the cut-off. "Ties", Nov 2,
--     balance_before = 1000. Trades: EURUSD +30 (08:00Z), USDJPY -20 (09:00Z), XAUUSD +20 (10:00Z),
--     GBPUSD +20 (12:00Z). By |P&L| then close time: EURUSD, USDJPY, XAUUSD; GBPUSD is "more".
--     pnl = 30 - 20 + 20 + 20 = 50, pct = 50 / 1000 * 100 = 5.0, 3 of 4 won -> 0.75
--     pcts: 3.0, -2.0, 2.0. more: 1 trade, +20, pct 2.0, r 0.2
do $$
declare
  c jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000006', '2026-11-02');
  t jsonb := c->'trades';
begin
  assert (c->>'balance_before')::numeric = 1000, c::text;
  assert (c->>'pnl_usd')::numeric = 50 and (c->>'pct')::numeric = 5, c::text;
  assert (c->>'trade_count')::int = 4 and (c->>'win_rate')::numeric = 0.75, c::text;
  assert t->0->>'symbol' = 'EURUSD' and (t->0->>'pct')::numeric = 3, t::text;
  assert t->1->>'symbol' = 'USDJPY' and (t->1->>'pct')::numeric = -2, t::text;
  assert t->2->>'symbol' = 'XAUUSD' and (t->2->>'pct')::numeric = 2, t::text;
  assert (c->>'more_count')::int = 1 and (c->>'more_pnl_usd')::numeric = 20, c::text;
  assert (c->>'more_pct')::numeric = 2 and (c->>'more_r')::numeric = 0.2, c::text;
  raise notice 'ok 13: top 3 tie-break by close time';
end $$;

-- 14. A trade or account that does not exist is refused like another user's (42501).
do $$
declare
  refused int := 0;
begin
  begin
    perform public.get_my_share_card('position', null, null, '99999999-0000-0000-0000-000000000001');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    perform public.get_my_share_card('day', 'a9999999-0000-0000-0000-000000000001', '2026-11-10');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  begin
    perform public.get_my_share_card('month', 'a9999999-0000-0000-0000-000000000001', '2026-11-10');
  exception when insufficient_privilege then refused := refused + 1;
  end;
  assert refused = 3, format('only %s of 3 calls were refused', refused);
  raise notice 'ok 14: nonexistent trade and account';
end $$;

-- 15. R falls back like the journal: the stored R when it is more than 0.01 away from 0, else
--     P&L / the account's average losing trade (all time), else null.
--     "RFall": losses -40 and -60 -> average loss = (40 + 60) / 2 = 50, counting the Nov 15 loss
--     for the Nov 2 cards too (the average is not cut off at the card's date).
--     position +100, no stored R:        100 / 50 = 2.0
--     position +25, stored R 1.5:        1.5
--     position +10, stored R 0.005:      treated as unset, 10 / 50 = 0.2
--     position -40, no stored R:         -40 / 50 = -0.8
--     day Nov 2 = 2.0 + 1.5 + 0.2 = 3.7 (rows in P&L order 100, 25, 10; nothing past the top 3)
--     month Nov = -0.8 + -60 / 50 (= -1.2) + 3.7 = 1.7, P&L = -40 - 60 + 100 + 25 + 10 = 35
--     Legacy trades (no account): average loss = 40 (only the -40 legacy loss), so
--     legacy +20 -> 20 / 40 = 0.5 and legacy -40 -> -40 / 40 = -1.0.
do $$
declare
  p_big jsonb := public.get_my_share_card('position', null, null, 'aaaaaaaa-0000-0000-0000-000000000003');
  p_stored jsonb := public.get_my_share_card('position', null, null, 'aaaaaaaa-0000-0000-0000-000000000004');
  p_tiny jsonb := public.get_my_share_card('position', null, null, 'aaaaaaaa-0000-0000-0000-000000000005');
  p_loss jsonb := public.get_my_share_card('position', null, null, 'aaaaaaaa-0000-0000-0000-000000000001');
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000007', '2026-11-02');
  m jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000007', '2026-11-20');
  l_win jsonb := public.get_my_share_card('position', null, null, '44444444-0000-0000-0000-000000000003');
  l_loss jsonb := public.get_my_share_card('position', null, null, '44444444-0000-0000-0000-000000000002');
begin
  assert (p_big->>'r')::numeric = 2.0, p_big::text;
  assert (p_stored->>'r')::numeric = 1.5, p_stored::text;
  assert (p_tiny->>'r')::numeric = 0.2, p_tiny::text;
  assert (p_loss->>'r')::numeric = -0.8, p_loss::text;
  assert (d->>'r')::numeric = 3.7, d::text;
  assert d->'trades'->0->>'symbol' = 'XAUUSD' and (d->'trades'->0->>'r')::numeric = 2.0, d::text;
  assert d->'trades'->1->>'symbol' = 'GBPUSD' and (d->'trades'->1->>'r')::numeric = 1.5, d::text;
  assert d->'trades'->2->>'symbol' = 'USDJPY' and (d->'trades'->2->>'r')::numeric = 0.2, d::text;
  assert (d->>'more_count')::int = 0 and d->'more_r' = 'null'::jsonb, d::text;
  assert (m->>'pnl_usd')::numeric = 35 and (m->>'r')::numeric = 1.7, m::text;
  assert (l_win->>'r')::numeric = 0.5, l_win::text;
  assert (l_loss->>'r')::numeric = -1.0, l_loss::text;
  raise notice 'ok 15: R falls back to P&L over average loss';
end $$;

-- 16. No stored R and no losing trade: R is null, never 0. "NoLoss", Nov 2: 40, 30, 20, 10.
--     Top 3 are 40, 30, 20; "more" is the 10. Every R is null, so the sums are null too.
--     Empty day / empty month: no trades, so R is null while P&L stays 0.
do $$
declare
  p jsonb := public.get_my_share_card('position', null, null, 'bbbbbbbb-0000-0000-0000-000000000001');
  d jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000008', '2026-11-02');
  m jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000008', '2026-11-02');
  e jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000008', '2026-11-10');
begin
  assert p->'r' = 'null'::jsonb and (p->>'pnl_usd')::numeric = 40, p::text;
  assert d->'r' = 'null'::jsonb and (d->>'pnl_usd')::numeric = 100, d::text;
  assert jsonb_array_length(d->'trades') = 3, d::text;
  assert d->'trades'->0->'r' = 'null'::jsonb and d->'trades'->1->'r' = 'null'::jsonb
     and d->'trades'->2->'r' = 'null'::jsonb, d::text;
  assert (d->>'more_count')::int = 1 and (d->>'more_pnl_usd')::numeric = 10, d::text;
  assert d->'more_r' = 'null'::jsonb, d::text;
  assert m->'r' = 'null'::jsonb and (m->>'pnl_usd')::numeric = 100, m::text;
  assert e->'r' = 'null'::jsonb and (e->>'pnl_usd')::numeric = 0 and d->'more_r' = 'null'::jsonb, e::text;
  raise notice 'ok 16: R is null without stored R or losses';
end $$;

-- 17. A total R is only returned when every trade in it has an R, otherwise null (a partial sum
--     would show "+2.0R" for a +$550 day). "PartialR" has no losing trade, so only a stored R counts.
--     Nov 2: +50 (R 2.0) and +500 (no R): day r null, pnl 550; rows in P&L order: XAUUSD r null, GBPUSD r 2.0.
--     Month Nov: contains trades without R -> r null, pnl = 550 + (400+300+200+100+50) + (400+300+200+100) = 2600.
--     Nov 3: top 3 (400, 300, 200) have R; "more" = +100 (R 1.0) and +50 (no R) -> more_r null, more_pnl 150.
--     Nov 4: top 3 are 400 (no R), 300, 200; "more" = +100 (R 1.0) only -> more_r 1.0, day r null.
do $$
declare
  d2 jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000009', '2026-11-02');
  m jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000009', '2026-11-20');
  d3 jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000009', '2026-11-03');
  d4 jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000009', '2026-11-04');
  p_r jsonb := public.get_my_share_card('position', null, null, 'cccccccc-0000-0000-0000-000000000001');
  p_none jsonb := public.get_my_share_card('position', null, null, 'cccccccc-0000-0000-0000-000000000002');
begin
  assert (d2->>'pnl_usd')::numeric = 550 and d2->'r' = 'null'::jsonb, d2::text;
  assert d2->'trades'->0->>'symbol' = 'XAUUSD' and d2->'trades'->0->'r' = 'null'::jsonb, d2::text;
  assert d2->'trades'->1->>'symbol' = 'GBPUSD' and (d2->'trades'->1->>'r')::numeric = 2.0, d2::text;
  assert (p_r->>'r')::numeric = 2.0 and p_none->'r' = 'null'::jsonb, p_r::text || p_none::text;
  assert (m->>'pnl_usd')::numeric = 2600 and m->'r' = 'null'::jsonb, m::text;
  assert (d3->>'more_count')::int = 2 and (d3->>'more_pnl_usd')::numeric = 150, d3::text;
  assert d3->'more_r' = 'null'::jsonb and d3->'r' = 'null'::jsonb, d3::text;
  assert (d3->'trades'->0->>'r')::numeric = 4.0 and (d3->'trades'->2->>'r')::numeric = 2.0, d3::text;
  assert d4->'r' = 'null'::jsonb and d4->'trades'->0->'r' = 'null'::jsonb, d4::text;
  assert (d4->>'more_count')::int = 1 and (d4->>'more_r')::numeric = 1.0, d4::text;
  raise notice 'ok 17: partial R totals are null';
end $$;

-- 18. First funding month & same-day deposit fallback ("MidMonthFund"):
--     starting_balance is null, first deposit +10000 on Nov 11, withdrawal -1000 on Nov 20.
--     Nov month: no balance before Nov 1 -> falls back to positive Nov deposits (10000).
--       pnl = 903.13, pct = 9.0313.
--     Nov 11 day: no balance before Nov 11 -> falls back to same-day deposit (10000).
--       pnl = 400, pct = 4.0.
--     Dec month: balance before Dec 1 = 10000 - 1000 + 903.13 = 9903.13 (normal path).
--       pnl = 990.31, pct = round(990.31 / 9903.13 * 100, 4) = 9.99997... -> 10.0000.
do $$
declare
  m_nov jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000010', '2026-11-17');
  d_nov11 jsonb := public.get_my_share_card('day', 'a1000000-0000-0000-0000-000000000010', '2026-11-11');
  m_dec jsonb := public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000010', '2026-12-05');
begin
  assert (m_nov->>'balance_before')::numeric = 10000, m_nov::text;
  assert (m_nov->>'pnl_usd')::numeric = 903.13 and (m_nov->>'pct')::numeric = 9.0313, m_nov::text;
  assert (d_nov11->>'balance_before')::numeric = 10000, d_nov11::text;
  assert (d_nov11->>'pnl_usd')::numeric = 400 and (d_nov11->>'pct')::numeric = 4, d_nov11::text;
  assert (m_dec->>'balance_before')::numeric = 9903.13, m_dec::text;
  assert (m_dec->>'pnl_usd')::numeric = 990.31 and (m_dec->>'pct')::numeric = 10, m_dec::text;
  assert m_nov->>'broker' = 'ST Markets' and d_nov11->>'broker' = 'ST Markets', m_nov::text;
  assert (public.get_my_share_card('month', 'a1000000-0000-0000-0000-000000000001', '2026-11-17')->'broker') = 'null'::jsonb;
  raise notice 'ok 18: opening funding month, same-day deposit fallback, and broker field';
end $$;
