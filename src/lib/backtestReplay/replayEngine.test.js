import { describe, expect, it } from 'vitest';
import {
  appendFutureBars,
  applyReplayTick,
  buildReplayBacktestPayload,
  calcReplayPnlUsd,
  calcReplayR,
  cancelReplayOrder,
  clampActiveHtfBar,
  closeAllReplayPositions,
  closeReplayPosition,
  combineLiveStats,
  computeClosedStats,
  computeReplayStats,
  createReplayState,
  cutReplayAtIndex,
  deserializeReplaySession,
  findNextSessionIndex,
  getReplayQuote,
  modifyReplayPosition,
  moveReplayToBreakeven,
  placeReplayOrder,
  rehydrateReplayState,
  serializeReplaySession,
  stepReplayBar,
  switchReplayTimeframe,
} from './replayEngine.js';

function makeBars(closes, startTs = Date.UTC(2026, 5, 1, 8, 0), stepMs = 900_000) {
  return closes.map((c, i) => {
    if (typeof c === 'object') {
      return { timestamp: startTs + i * stepMs, volume: 100, ...c };
    }
    return {
      timestamp: startTs + i * stepMs,
      open: c,
      high: c + 2,
      low: c - 2,
      close: c,
      volume: 100,
    };
  });
}

describe('replayEngine P&L and R math', () => {
  it('calculates exact XAUUSD, EURUSD, USDJPY, NAS100, and BTCUSDT P&L', () => {
    // Gold: 0.10 lot * 100 oz * +$10 move = +$100
    expect(calcReplayPnlUsd({ symbolId: 'XAUUSD', side: 'buy', entryPrice: 2650, exitPrice: 2660, volume: 0.1 })).toBe(100);
    // EURUSD: 1.00 lot * 100,000 * +0.0050 (50 pips) = +$500
    expect(calcReplayPnlUsd({ symbolId: 'EURUSD', side: 'buy', entryPrice: 1.1, exitPrice: 1.105, volume: 1 })).toBe(500);
    // USDJPY: 1.00 lot * 100,000 * (150 - 149) / 149 ≈ +$671.14 for sell
    expect(calcReplayPnlUsd({ symbolId: 'USDJPY', side: 'sell', entryPrice: 150, exitPrice: 149, volume: 1 })).toBe(671.14);
    // NAS100: 2 lots * +50 pts = +$100
    expect(calcReplayPnlUsd({ symbolId: 'NAS100', side: 'buy', entryPrice: 21000, exitPrice: 21050, volume: 2 })).toBe(100);
    // BTCUSDT: 0.5 lots * +$1000 = +$500
    expect(calcReplayPnlUsd({ symbolId: 'BTCUSDT', side: 'buy', entryPrice: 95000, exitPrice: 96000, volume: 0.5 })).toBe(500);
  });

  it('computes signed R-multiples relative to initial SL', () => {
    expect(calcReplayR({ side: 'buy', entryPrice: 2650, exitPrice: 2670, slPrice: 2640 })).toBe(2);
    expect(calcReplayR({ side: 'buy', entryPrice: 2650, exitPrice: 2640, slPrice: 2640 })).toBe(-1);
    expect(calcReplayR({ side: 'sell', entryPrice: 2650, exitPrice: 2620, slPrice: 2660 })).toBe(3);
    expect(calcReplayR({ side: 'buy', entryPrice: 2650, exitPrice: 2670, slPrice: 0 })).toBeNull();
  });
});

describe('replayEngine market orders, SL/TP, and conservative intrabar hits', () => {
  it('fills a market buy and hits TP cleanly on a subsequent bar', () => {
    const bars = makeBars([
      { open: 2648, high: 2652, low: 2646, close: 2650 },
      { open: 2650, high: 2658, low: 2647, close: 2656 },
      { open: 2656, high: 2672, low: 2655, close: 2670 },
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    const placed = placeReplayOrder(state, { side: 'buy', orderType: 'market', volume: 0.1, sl: 2640, tp: 2670 });
    expect(placed.ok).toBe(true);
    state = placed.state;
    expect(state.positions).toHaveLength(1);

    // Step 1: floating profit (+$60), neither SL nor TP hit
    let step = stepReplayBar(state, 1);
    state = step.state;
    expect(state.positions).toHaveLength(1);
    expect(computeReplayStats(state).floatingPnl).toBe(60);

    // Step 2: bar high 2672 hits TP 2670 -> closes for +$200 (+2R)
    step = stepReplayBar(state, 1);
    state = step.state;
    expect(state.positions).toHaveLength(0);
    expect(state.closedTrades).toHaveLength(1);
    expect(state.closedTrades[0].closeReason).toBe('tp');
    expect(state.closedTrades[0].pnlUsd).toBe(200);
    expect(state.closedTrades[0].rMultiple).toBe(2);
    expect(state.balance).toBe(10200);
    expect(step.events).toEqual([
      expect.objectContaining({ type: 'tp_hit', closePrice: 2670, pnlUsd: 200 }),
    ]);
  });

  it('conservatively fills SL first when both SL and TP fall inside the same bar range', () => {
    const bars = makeBars([
      { open: 2650, high: 2651, low: 2649, close: 2650 },
      { open: 2650, high: 2680, low: 2630, close: 2675 },
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    state = placeReplayOrder(state, { side: 'buy', orderType: 'market', volume: 0.1, sl: 2640, tp: 2670 }).state;
    const step = stepReplayBar(state, 1);
    expect(step.state.positions).toHaveLength(0);
    expect(step.state.closedTrades[0].closeReason).toBe('sl');
    expect(step.state.closedTrades[0].pnlUsd).toBe(-100);
    expect(step.state.balance).toBe(9900);
  });

  it('triggers pending limit and stop orders when price crosses trigger level', () => {
    const bars = makeBars([
      { open: 2650, high: 2652, low: 2648, close: 2650 },
      { open: 2650, high: 2651, low: 2638, close: 2645 }, // fills Buy Limit @ 2640
      { open: 2645, high: 2662, low: 2644, close: 2660 }, // hits TP @ 2660
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    // Reject invalid buy limit above current price
    expect(placeReplayOrder(state, { side: 'buy', orderType: 'limit', volume: 0.1, entryPrice: 2660 }).ok).toBe(false);

    const placed = placeReplayOrder(state, { side: 'buy', orderType: 'limit', volume: 0.1, entryPrice: 2640, sl: 2630, tp: 2660 });
    expect(placed.ok).toBe(true);
    state = placed.state;
    expect(state.pendingOrders).toHaveLength(1);

    // Step 1 triggers the limit order
    const step1 = stepReplayBar(state, 1);
    state = step1.state;
    expect(state.pendingOrders).toHaveLength(0);
    expect(state.positions).toHaveLength(1);
    expect(state.positions[0].openPrice).toBe(2640);
    expect(step1.events[0].type).toBe('order_filled');

    // Step 2 hits TP @ 2660 -> +$200
    const step2 = stepReplayBar(state, 1);
    state = step2.state;
    expect(state.positions).toHaveLength(0);
    expect(state.closedTrades[0].pnlUsd).toBe(200);
  });

  it('supports modify SL/TP, breakeven, partial close, close all, and cancel order', () => {
    const bars = makeBars([
      { open: 2650, high: 2651, low: 2649, close: 2650 },
      { open: 2650, high: 2662, low: 2650, close: 2660 },
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    const posRes = placeReplayOrder(state, { side: 'buy', orderType: 'market', volume: 0.2, sl: 2640, tp: 2680 });
    state = posRes.state;
    const ordRes = placeReplayOrder(state, { side: 'sell', orderType: 'limit', volume: 0.1, entryPrice: 2690 });
    state = ordRes.state;

    // Cancel pending
    state = cancelReplayOrder(state, ordRes.id).state;
    expect(state.pendingOrders).toHaveLength(0);

    // Advance 1 bar -> price is 2660 (+$200 floating)
    state = stepReplayBar(state, 1).state;
    // Move to BE
    const be = moveReplayToBreakeven(state, posRes.id);
    expect(be.ok).toBe(true);
    state = be.state;
    expect(state.positions[0].sl).toBe(2650);

    // Modify TP to 2690
    const mod = modifyReplayPosition(state, posRes.id, { tp: 2690 });
    expect(mod.ok).toBe(true);
    state = mod.state;
    expect(state.positions[0].tp).toBe(2690);

    // Partial close 0.10 lot at 2660 -> +$100 realized, 0.10 lot remains
    const partial = closeReplayPosition(state, posRes.id, { volume: 0.1 });
    expect(partial.ok).toBe(true);
    state = partial.state;
    expect(state.positions[0].volume).toBe(0.1);
    expect(state.closedTrades[0].closeReason).toBe('partial');
    expect(state.balance).toBe(10100);

    // Close all remaining
    const all = closeAllReplayPositions(state);
    expect(all.closedCount).toBe(1);
    expect(all.state.positions).toHaveLength(0);
    expect(all.state.balance).toBe(10200);
  });

  it('applies optional spread symmetrically around bar close', () => {
    const bars = makeBars([2650]);
    const noSpread = createReplayState({ symbolId: 'XAUUSD', bars, cursorIndex: 0, spreadEnabled: false });
    const withSpread = createReplayState({ symbolId: 'XAUUSD', bars, cursorIndex: 0, spreadEnabled: true });
    expect(getReplayQuote(noSpread)).toMatchObject({ bid: 2650, ask: 2650, spread: 0 });
    expect(getReplayQuote(withSpread)).toMatchObject({ bid: 2649.9, ask: 2650.1, spread: 0.2 });
  });

  it('cuts to a new bar index cleanly and appends future bars without duplicating timestamps', () => {
    const bars = makeBars([2650, 2655, 2660]);
    let state = createReplayState({ symbolId: 'XAUUSD', bars, cursorIndex: 2 });
    state = placeReplayOrder(state, { side: 'buy', volume: 0.1 }).state;
    const cut = cutReplayAtIndex(state, 1);
    expect(cut.cursorIndex).toBe(1);
    expect(cut.startIndex).toBe(1);
    expect(cut.positions).toHaveLength(0);
    expect(cut.balance).toBe(10000);

    const extra = makeBars([2660, 2665, 2670], bars[2].timestamp);
    const extended = appendFutureBars(cut, extra);
    expect(extended.bars).toHaveLength(5);
    expect(extended.bars.at(-1).close).toBe(2670);
  });

  it('builds a valid Strategy Lab createBacktest payload from closed replay trades', () => {
    const bars = makeBars([
      { open: 2650, high: 2651, low: 2649, close: 2650 },
      { open: 2650, high: 2672, low: 2649, close: 2670 },
      { open: 2670, high: 2682, low: 2668, close: 2680 },
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    state = placeReplayOrder(state, { side: 'buy', volume: 0.1, sl: 2640, tp: 2670 }).state;
    state = stepReplayBar(state, 1).state; // +200 win
    state = placeReplayOrder(state, { side: 'sell', volume: 0.1, sl: 2680, tp: 2650 }).state;
    state = stepReplayBar(state, 1).state; // -100 loss

    const payload = buildReplayBacktestPayload({ name: 'London Breakout Replay', state });
    expect(payload.name).toBe('London Breakout Replay');
    expect(payload.currency).toBe('usd');
    expect(payload.reportMeta.symbol).toBe('XAUUSD');
    expect(payload.reportMeta.tradeCount).toBe(2);
    expect(payload.reportMeta.wins).toBe(1);
    expect(payload.reportMeta.losses).toBe(1);
    expect(payload.reportMeta.totalPnl).toBe(100);
    expect(payload.reportMeta.profitFactor).toBe(2);
    expect(payload.reportMeta.trades).toHaveLength(2);
    expect(payload.dailyRows).toHaveLength(1);
    expect(payload.dailyRows[0]).toMatchObject({
      date: '2026-06-01',
      pnl_usd: 100,
      trade_count: 2,
      wins: 1,
      losses: 1,
      be_count: 0,
    });
    expect(payload.reportMeta.breakdown.initialDeposit).toBe(10000);
    expect(payload.reportMeta.breakdown.source).toBe('manual_replay');
  });

  it('switches timeframes without losing positions and clamps the active HTF candle to prevent future leaks', () => {
    const t0 = Date.UTC(2026, 5, 1, 10, 0); // 10:00 UTC
    const ltfBars = [
      { timestamp: t0, open: 2650, high: 2654, low: 2648, close: 2652, volume: 10 },
      { timestamp: t0 + 900_000, open: 2652, high: 2656, low: 2651, close: 2655, volume: 12 }, // 10:15 (current cursor)
      { timestamp: t0 + 1_800_000, open: 2655, high: 2699, low: 2620, close: 2690, volume: 30 }, // 10:30 UNREVEALED
    ];
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars: ltfBars, cursorIndex: 1 });
    state = placeReplayOrder(state, { side: 'buy', volume: 0.1, sl: 2640, tp: 2680 }).state;

    // Full 1h candle at 10:00 contains the unrevealed 10:30 spike to 2699 / drop to 2620!
    const htfBars = [
      { timestamp: t0 - 3_600_000, open: 2640, high: 2651, low: 2639, close: 2650, volume: 100 },
      { timestamp: t0, open: 2650, high: 2699, low: 2620, close: 2690, volume: 52 },
      { timestamp: t0 + 3_600_000, open: 2690, high: 2705, low: 2685, close: 2700, volume: 80 },
    ];

    const revealedLtf = state.bars.slice(0, state.cursorIndex + 1);
    const switched = switchReplayTimeframe(state, {
      nextTfId: '1h',
      nextBars: htfBars,
      anchorTs: ltfBars[1].timestamp,
      revealedPrevBars: revealedLtf,
    });

    expect(switched.tfId).toBe('1h');
    expect(switched.positions).toHaveLength(1);
    expect(switched.cursorIndex).toBe(1);
    expect(switched.exactAnchorTs).toBe(ltfBars[1].timestamp);
    expect(switched.pendingFullActiveBar).toEqual(htfBars[1]);
    // Clamped 10:00 1h candle reflects ONLY 10:00 + 10:15 (high 2656, low 2648, close 2655) — NO 2699/2620 leak!
    expect(switched.bars[1]).toEqual({
      timestamp: t0,
      open: 2650,
      high: 2656,
      low: 2648,
      close: 2655,
      volume: 22,
    });

    // Stepping +1 on 1h finishes the clamped 10:00 bar FIRST before moving to 11:00!
    const finished = stepReplayBar(switched, 1);
    expect(finished.state.cursorIndex).toBe(1);
    expect(finished.state.pendingFullActiveBar).toBeNull();
    expect(finished.state.bars[1]).toEqual(htfBars[1]);

    // Switching back down from clamped 1h to 15m using exactAnchorTs preserves 10:15 without rewinding to 10:00!
    const backTo15m = switchReplayTimeframe(switched, {
      nextTfId: '15m',
      nextBars: ltfBars,
      anchorTs: switched.exactAnchorTs,
    });
    expect(backTo15m.cursorIndex).toBe(1);
    expect(backTo15m.bars[1].timestamp).toBe(ltfBars[1].timestamp);

    // Also verify standalone clampActiveHtfBar doesn't mutate input
    const clamped = clampActiveHtfBar(htfBars, 1, 3_600_000, revealedLtf);
    expect(htfBars[1].high).toBe(2699);
    expect(clamped[1].high).toBe(2656);
  });

  it('finds next London, New York, and Next Day session indices cleanly', () => {
    // Hourly bars starting at 04:00 UTC on June 1 -> 04,05,06,07(London),...,13(NY),...,00(Next Day)
    const start = Date.UTC(2026, 5, 1, 4, 0);
    const bars = Array.from({ length: 24 }, (_, i) => ({
      timestamp: start + i * 3_600_000,
      open: 2650,
      high: 2652,
      low: 2648,
      close: 2650,
      volume: 100,
    }));
    expect(findNextSessionIndex(bars, 0, 'london')).toBe(3); // 07:00 UTC
    expect(findNextSessionIndex(bars, 3, 'ny')).toBe(9); // 13:00 UTC
    expect(findNextSessionIndex(bars, 9, 'next_day')).toBe(20); // 00:00 UTC June 2
    expect(findNextSessionIndex(bars, 23, 'london')).toBe(-1);
  });

  it('serializes, deserializes, and rehydrates active replay sessions and matches split stats', () => {
    const bars = makeBars([
      { open: 2650, high: 2651, low: 2649, close: 2650 },
      { open: 2650, high: 2672, low: 2649, close: 2670 },
      { open: 2670, high: 2675, low: 2665, close: 2672 },
    ]);
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    state = placeReplayOrder(state, { side: 'buy', volume: 0.1, sl: 2640, tp: 2670 }).state;
    state = stepReplayBar(state, 1).state;
    state = placeReplayOrder(state, { side: 'buy', volume: 0.1 }).state;
    state = stepReplayBar(state, 1).state;

    // Split stats equal full computeReplayStats
    const closed = computeClosedStats(state.closedTrades);
    expect(combineLiveStats(closed, state)).toEqual(computeReplayStats(state));

    // Persistence round-trip
    const serialized = serializeReplaySession(state);
    const parsed = deserializeReplaySession(JSON.stringify(serialized));
    expect(parsed).not.toBeNull();
    expect(parsed.balance).toBe(10200);
    expect(parsed.positions).toHaveLength(1);
    expect(parsed.closedTrades).toHaveLength(1);

    const restored = rehydrateReplayState(parsed, { bars, cursorIndex: 2, startIndex: 0 });
    expect(restored.balance).toBe(10200);
    expect(restored.positions).toHaveLength(1);
    expect(restored.closedTrades).toHaveLength(1);
  });

  it('simulates live intrabar ticks: triggers pending limits, fills market buys mid-candle, and hits TP on exact tick', () => {
    const t0 = Date.UTC(2026, 5, 1, 10, 0);
    const bars = [
      { timestamp: t0, open: 2648, high: 2652, low: 2647, close: 2650, volume: 100 },
      { timestamp: t0 + 900_000, open: 2650, high: 2672, low: 2638, close: 2670, volume: 300 },
    ];
    let state = createReplayState({ symbolId: 'XAUUSD', tfId: '15m', initialBalance: 10000, bars, cursorIndex: 0 });
    // Place Buy Limit @ 2640 with SL 2630 and TP 2670
    state = placeReplayOrder(state, { side: 'buy', orderType: 'limit', volume: 0.1, entryPrice: 2640, sl: 2630, tp: 2670 }).state;

    // Tick 1: candle opens at 2650 and dips to 2639 -> triggers Buy Limit @ 2640 MID-CANDLE!
    const t1 = applyReplayTick(state, {
      targetIndex: 1,
      bar: { timestamp: bars[1].timestamp, open: 2650, high: 2650, low: 2639, close: 2639, volume: 60 },
      prevPrice: 2650,
      tickPrice: 2639,
      progress: 0.25,
      isFinalTick: false,
    });
    state = t1.state;
    expect(state.cursorIndex).toBe(0); // Candle still forming!
    expect(state.formingBar.close).toBe(2639);
    expect(state.pendingOrders).toHaveLength(0);
    expect(state.positions).toHaveLength(1);
    expect(state.positions[0].openPrice).toBe(2640);
    expect(getReplayQuote(state).mid).toBe(2639); // Quote reflects live ticking price!

    // User places a manual market Buy mid-candle right at the 2639 wick!
    const midBuy = placeReplayOrder(state, { side: 'buy', orderType: 'market', volume: 0.1, sl: 2630, tp: 2670 });
    expect(midBuy.ok).toBe(true);
    expect(midBuy.position.openPrice).toBe(2639);
    state = midBuy.state;

    // Tick 2 (final): candle surges to 2670 -> hits TP @ 2670 on BOTH positions and closes the candle!
    const t2 = applyReplayTick(state, {
      targetIndex: 1,
      bar: bars[1],
      prevPrice: 2639,
      tickPrice: 2670,
      progress: 1,
      isFinalTick: true,
    });
    state = t2.state;
    expect(t2.closedCandle).toBe(true);
    expect(state.cursorIndex).toBe(1);
    expect(state.formingBar).toBeNull();
    expect(state.positions).toHaveLength(0);
    expect(state.closedTrades).toHaveLength(2);
    expect(state.closedTrades[0].pnlUsd).toBe(300); // 2640 -> 2670
    expect(state.closedTrades[1].pnlUsd).toBe(310); // 2639 -> 2670
    expect(state.balance).toBe(10610);
  });
});
