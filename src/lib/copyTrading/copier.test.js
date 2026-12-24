import { describe, expect, it } from 'vitest';
import {
  buildCopierOrderPayload,
  checkSlippageGuard,
  computeCopyVolume,
  computeCopierCloseVolume,
  detectCircularRoute,
  pipSizeForSpec,
  snapVolumeDown,
  summarizeCopyBatch,
} from './copier.js';

describe('copy trading engine', () => {
  it('computes fixed, multiplier, and equity_ratio lot sizes with conservative floor rounding', () => {
    const spec = { volume_min: 0.01, volume_max: 50, volume_step: 0.01, contract_size: 100 };

    expect(
      computeCopyVolume({
        masterVolume: 0.2,
        rule: { lotMode: 'fixed', fixedLot: 0.05, maxLot: 1 },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.05, skipped: false });

    expect(
      computeCopyVolume({
        masterVolume: 0.15,
        rule: { lotMode: 'multiplier', multiplier: 0.5, maxLot: 5 },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.07, skipped: false }); // 0.075 floors conservatively to 0.07

    // Equity ratio: Master $10,000 -> Copier $25,000 => 2.5x * 0.10 = 0.25 lots
    expect(
      computeCopyVolume({
        masterVolume: 0.1,
        rule: { lotMode: 'equity_ratio', maxLot: 5 },
        masterAccount: { equity: 10000, currency: 'USD' },
        copierAccount: { equity: 25000, currency: 'USD' },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.25, skipped: false, clampedToMax: false });

    // Cent account normalization: Master $1,000 USD vs Copier 50,000 USC ($500 USD) => 0.5x
    expect(
      computeCopyVolume({
        masterVolume: 0.2,
        rule: { lotMode: 'equity_ratio', maxLot: 5 },
        masterAccount: { equity: 1000, currency: 'USD' },
        copierAccount: { equity: 50000, currency: 'USC' },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.1, skipped: false });
  });

  it('enforces maxLot cap and skipBelowMin safety rule', () => {
    const spec = { volume_min: 0.01, volume_max: 100, volume_step: 0.01 };

    expect(
      computeCopyVolume({
        masterVolume: 2,
        rule: { lotMode: 'multiplier', multiplier: 2, maxLot: 0.5 },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.5, clampedToMax: true, skipped: false });

    expect(
      computeCopyVolume({
        masterVolume: 0.01,
        rule: { lotMode: 'multiplier', multiplier: 0.2, skipBelowMin: true },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0, skipped: true });

    expect(
      computeCopyVolume({
        masterVolume: 0.01,
        rule: { lotMode: 'multiplier', multiplier: 0.2, skipBelowMin: false },
        copierSpec: spec,
      }),
    ).toMatchObject({ volume: 0.01, clampedToMin: true, skipped: false });
  });

  it('prevents self-copy, duplicate routes, and circular loops', () => {
    expect(detectCircularRoute([], 'acc-1', 'acc-1').valid).toBe(false);

    const routes = [
      { id: 'r1', masterAccountId: 'acc-1', copierAccountId: 'acc-2' },
      { id: 'r2', masterAccountId: 'acc-2', copierAccountId: 'acc-3' },
    ];
    expect(detectCircularRoute(routes, 'acc-1', 'acc-2').valid).toBe(false); // duplicate
    expect(detectCircularRoute(routes, 'acc-2', 'acc-1').valid).toBe(false); // 2-node cycle
    expect(detectCircularRoute(routes, 'acc-3', 'acc-1').valid).toBe(false); // 3-node cycle
    expect(detectCircularRoute(routes, 'acc-1', 'acc-3').valid).toBe(true); // DAG fan-out allowed
    expect(detectCircularRoute(routes, 'acc-1', 'acc-2', 'r1').valid).toBe(true); // editing self ok
  });

  it('blocks market orders when adverse slippage exceeds maxSlippagePips', () => {
    const goldSpec = { digits: 2, point: 0.01 }; // pip = 0.10
    expect(pipSizeForSpec(goldSpec)).toBe(0.1);
    // 3-digit Gold (e.g. Exness XAUUSDm, point=0.001) STILL uses $0.10 per pip, NOT $0.01!
    const gold3d = { broker_symbol: 'XAUUSDm', digits: 3, point: 0.001 };
    expect(pipSizeForSpec(gold3d)).toBe(0.1);
    expect(pipSizeForSpec({ broker_symbol: 'USDJPYm', digits: 3, point: 0.001 })).toBe(0.01);
    expect(
      checkSlippageGuard({
        side: 'sell',
        orderType: 'market',
        masterPrice: 4485.0,
        copierQuote: { bid: 4484.853, ask: 4485.05 },
        maxSlippagePips: 5,
        spec: gold3d,
      }),
    ).toMatchObject({ blocked: false, slippagePips: 1.47 });

    // BUY at 2650.00, copier Ask spiked to 2650.80 -> +8.0 pips adverse > 5p max
    expect(
      checkSlippageGuard({
        side: 'buy',
        orderType: 'market',
        masterPrice: 2650.0,
        copierQuote: { bid: 2650.6, ask: 2650.8 },
        maxSlippagePips: 5,
        spec: goldSpec,
      }),
    ).toMatchObject({ blocked: true, slippagePips: 8 });

    // BUY at 2650.00, copier Ask is 2649.50 -> -5.0 pips (better price!) -> allowed
    expect(
      checkSlippageGuard({
        side: 'buy',
        orderType: 'market',
        masterPrice: 2650.0,
        copierQuote: { bid: 2649.3, ask: 2649.5 },
        maxSlippagePips: 5,
        spec: goldSpec,
      }),
    ).toMatchObject({ blocked: false, slippagePips: -5 });

    // Pending orders skip market slippage guard
    expect(
      checkSlippageGuard({
        side: 'buy',
        orderType: 'buy_limit',
        masterPrice: 2650.0,
        copierQuote: { bid: 2660.0, ask: 2660.2 },
        maxSlippagePips: 5,
        spec: goldSpec,
      }).blocked,
    ).toBe(false);
  });

  it('builds deterministic copier payloads and mirrors SL/TP cleanly when inverted', () => {
    const masterPayload = {
      client_order_id: 'abc-123',
      symbol: 'XAUUSD',
      side: 'buy',
      order_type: 'market',
      volume: 0.1,
      sl: 2640,
      tp: 2670,
    };

    const normal = buildCopierOrderPayload({
      masterPayload,
      masterResult: { filled_price: 2650, mt5_ticket: 999 },
      route: { id: 'route-1', copySlTp: true, invertSide: false },
      copierVolume: 0.05,
      copierSpec: { digits: 2 },
    });
    expect(normal).toMatchObject({
      client_order_id: 'copy-route-1-abc-123',
      side: 'buy',
      order_type: 'market',
      volume: 0.05,
      sl: 2640,
      tp: 2670,
      setup_tag: 'COPY',
    });

    // Inverted SELL at 2650: 10pt SL goes above (2660), 20pt TP goes below (2630)
    const inverted = buildCopierOrderPayload({
      masterPayload,
      masterResult: { filled_price: 2650, mt5_ticket: 999 },
      route: { id: 'route-2', copySlTp: true, invertSide: true },
      copierVolume: 0.05,
      copierSpec: { digits: 2 },
    });
    expect(inverted).toMatchObject({
      side: 'sell',
      order_type: 'market',
      sl: 2660,
      tp: 2630,
    });
  });

  it('calculates proportional partial-close volume and batch summaries cleanly', () => {
    const spec = { volume_min: 0.01, volume_step: 0.01 };
    // Master closes 50% (0.10 of 0.20) -> Copier closes 50% of 0.06 = 0.03
    expect(
      computeCopierCloseVolume({
        masterCloseVolume: 0.1,
        masterPositionVolume: 0.2,
        copierPositionVolume: 0.06,
        copierSpec: spec,
      }),
    ).toBe(0.03);

    // Full close returns null
    expect(
      computeCopierCloseVolume({
        masterCloseVolume: null,
        masterPositionVolume: 0.2,
        copierPositionVolume: 0.06,
        copierSpec: spec,
      }),
    ).toBeNull();

    expect(snapVolumeDown(0.1, { volumeMin: 0.01, volumeStep: 0.01 })).toBe(0.1);
    expect(
      summarizeCopyBatch('Copied to', [
        { status: 'copied' },
        { status: 'skipped' },
      ]),
    ).toMatchObject({ copied: 1, skipped: 1, failed: 0, tone: 'warning' });
  });
});
