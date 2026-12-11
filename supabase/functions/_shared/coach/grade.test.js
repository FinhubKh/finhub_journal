import { describe, expect, it } from 'vitest';
import { computeGrade } from './grade.js';

const baseline = { trade_count: 40, expectancy: 10, avg_loss: 50 };

function period(over = {}) {
  return {
    trade_count: 4,
    expectancy: 12,
    streaks: { worst_loss_streak: 1 },
    worst_trade: { pnl_usd: -40 },
    ...over,
  };
}

describe('computeGrade', () => {
  it('gives A when expectancy beats baseline, no 3-loss streak and no oversized loss', () => {
    const g = computeGrade({ period: period(), baseline });
    expect(g.grade).toBe('A');
    expect(g.score).toBe(4);
    expect(g.reasons).toHaveLength(3);
  });

  it('gives B when expectancy is positive but below baseline', () => {
    expect(computeGrade({ period: period({ expectancy: 5 }), baseline }).grade).toBe('B');
  });

  it('gives 0 expectancy points for a losing period even if baseline is worse', () => {
    const g = computeGrade({ period: period({ expectancy: -5 }), baseline: { ...baseline, expectancy: -20 } });
    expect(g.score).toBe(2);
    expect(g.grade).toBe('C');
  });

  it('takes the discipline point away at a 3-loss streak', () => {
    expect(computeGrade({ period: period({ streaks: { worst_loss_streak: 3 } }), baseline }).score).toBe(3);
  });

  it('takes the risk point away when a loss is over 2x the baseline average loss', () => {
    expect(computeGrade({ period: period({ worst_trade: { pnl_usd: -101 } }), baseline }).score).toBe(3);
    expect(computeGrade({ period: period({ worst_trade: { pnl_usd: -100 } }), baseline }).score).toBe(4);
  });

  it('gives D when everything goes wrong', () => {
    const g = computeGrade({
      period: period({ expectancy: -30, streaks: { worst_loss_streak: 4 }, worst_trade: { pnl_usd: -400 } }),
      baseline,
    });
    expect(g.grade).toBe('D');
    expect(g.score).toBe(0);
  });

  it('writes negative money as -$5.00, not $-5.00', () => {
    const g = computeGrade({ period: period({ expectancy: -5 }), baseline });
    expect(g.reasons[0]).toBe('expectancy -$5.00 per trade is not positive (+0)');
    expect(g.reasons.join('\n')).not.toContain('$-');
    const rounded = computeGrade({ period: period({ expectancy: -0.001 }), baseline });
    expect(rounded.reasons[0]).toBe('expectancy $0.00 per trade is not positive (+0)');
  });

  it('without a baseline: +2 for positive expectancy and the risk point is kept', () => {
    const g = computeGrade({ period: period({ worst_trade: { pnl_usd: -900 } }), baseline: { trade_count: 0 } });
    expect(g.score).toBe(4);
  });
});
