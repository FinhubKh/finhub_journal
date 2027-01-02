import { describe, expect, it } from 'vitest';
import { overviewDenominationLabel, overviewEdgeLine, portfolioRiskHint } from './overviewHealth.js';

describe('overviewDenominationLabel', () => {
  it('uppercases usd and names cent accounts', () => {
    expect(overviewDenominationLabel('usd')).toBe('USD');
    expect(overviewDenominationLabel('cent')).toBe('Cent');
  });
});

describe('overviewEdgeLine', () => {
  const base = { trades: 2361, wr: 29.4, totalPnl: 3286.87, avgWin: 20.52, avgLoss: -6.52, expectancy: 1.39, denomination: 'usd' };

  it('returns null with no closed trades', () => {
    expect(overviewEdgeLine({ ...base, trades: 0 })).toBeNull();
  });

  it('explains a profitable low win-rate book', () => {
    expect(overviewEdgeLine(base)).toBe('Profitable with a 29% win rate because winners are 3.15× losers.');
  });

  it('uses the high win-rate profitable sentence', () => {
    expect(overviewEdgeLine({ ...base, wr: 62, avgWin: 14, avgLoss: -10 })).toBe(
      'Profitable with a 62% win rate. Winners are 1.40× losers.',
    );
  });

  it('falls back to expectancy when payoff is missing', () => {
    expect(overviewEdgeLine({ ...base, avgWin: 0, avgLoss: 0 })).toBe('Profitable. Expectancy +$1.39 per trade.');
  });

  it('falls back to expectancy when a profitable book has payoff below 1', () => {
    expect(overviewEdgeLine({ ...base, avgWin: 8, avgLoss: -10 })).toBe('Profitable. Expectancy +$1.39 per trade.');
  });

  it('describes a losing book', () => {
    expect(overviewEdgeLine({ ...base, totalPnl: -120, avgWin: 8, avgLoss: -10 })).toBe(
      'Down $120.00 with a 29% win rate. Winners are 0.80× losers.',
    );
  });

  it('describes a losing book when payoff is missing', () => {
    expect(overviewEdgeLine({ ...base, totalPnl: -120, avgWin: 0, avgLoss: 0, expectancy: -1.39 })).toBe(
      'Down $120.00. Expectancy -$1.39 per trade.',
    );
  });

  it('describes a flat book', () => {
    expect(overviewEdgeLine({ ...base, totalPnl: 0 })).toBe('Flat with a 29% win rate.');
  });
});

describe('portfolioRiskHint', () => {
  it('prefixes only in portfolio scope', () => {
    expect(portfolioRiskHint('16.1% of capital', true)).toBe('Worst account · 16.1% of capital');
    expect(portfolioRiskHint('16.1% of capital', false)).toBe('16.1% of capital');
    expect(portfolioRiskHint(undefined, true)).toBeUndefined();
  });
});
