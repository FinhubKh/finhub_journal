import { describe, expect, it } from 'vitest';
import { factCheck } from './factcheck.js';

// The rows the prompt showed the model (toPromptTrades): local open/close clock times.
const ROWS = [
  { ref: 'T1', open: '2026-12-07 00:55', close: '2026-12-07 01:12', symbol: 'BTCUSD', direction: 'buy' },
  { ref: 'T2', open: '2026-12-06 15:26', close: '2026-12-06 15:33', symbol: 'BTCUSDT', direction: 'sell' },
  { ref: 'T3', open: '2026-12-06 14:00', close: '2026-12-06 14:20', symbol: 'XAUUSDc', direction: 'buy' },
];

describe('factCheck', () => {
  it('flags the invented trade we saw live (a 00:55 BTCUSD buy called "the 21:40 XAUUSD short")', () => {
    const errors = factCheck(['Taking the 21:40 XAUUSD short (T1) resulted in a $6724.13 loss.'], [ROWS[0]]);
    expect(errors.some((e) => e.includes('21:40 XAUUSD'))).toBe(true);
    expect(errors.some((e) => e.includes('T1'))).toBe(true);
  });

  it('accepts a trade described by its own open or close time, symbol and direction', () => {
    expect(factCheck(['The 00:55 BTCUSD buy cost you most.', 'It closed at the 01:12 BTCUSD buy exit.'], ROWS)).toEqual([]);
    expect(factCheck(['The 15:26 BTCUSDT Sell was clean.', 'the 14:00 XAUUSDc long'], ROWS)).toEqual([]);
  });

  it('matches a symbol with or without the broker suffix', () => {
    expect(factCheck(['the 14:00 XAUUSD buy', 'Gold (XAUUSD) was your best market.'], ROWS)).toEqual([]);
  });

  it('flags a time that no trade of that symbol opened or closed at', () => {
    const [error] = factCheck(['the 09:10 BTCUSD buy'], ROWS);
    expect(error).toContain('09:10 BTCUSD');
  });

  it('flags a direction that does not match the trade at that time', () => {
    const [error] = factCheck(['the 00:55 BTCUSD short'], ROWS);
    expect(error).toContain('was a buy');
  });

  it('flags a symbol that is not in the data, even without a time', () => {
    const [error] = factCheck(['Your EURUSD trades were the weak spot.'], ROWS);
    expect(error).toContain('EURUSD');
  });

  it('pads a one-digit hour', () => {
    const rows = [{ ref: 'T1', open: '2026-12-07 07:05', close: '2026-12-07 07:30', symbol: 'XAUUSD', direction: 'sell' }];
    expect(factCheck(['the 7:05 XAUUSD sell'], rows)).toEqual([]);
  });

  it('leaves times that describe no trade alone (rules, cut-offs, sessions)', () => {
    expect(factCheck(['No trades after 21:00.', 'Stop at 2 losses before 10:00 London.', 'NY session was strong.'], ROWS)).toEqual([]);
  });

  it('checks Khmer text the same way (symbols and times stay in Latin script)', () => {
    expect(factCheck(['ការជួញដូរ 00:55 BTCUSD buy ខាតច្រើនជាងគេ'], ROWS)).toEqual([]);
    expect(factCheck(['ការជួញដូរ 21:40 XAUUSD ខាតច្រើន'], [ROWS[0]])).toHaveLength(1);
  });

  it('flags refs in the text, which belong only in trade_refs', () => {
    const [error] = factCheck(['That loss (T3) was avoidable.'], ROWS);
    expect(error).toContain('T3');
  });

  it('accepts extra known symbols (from the stats, when the trade list is capped)', () => {
    expect(factCheck(['EURUSD was flat'], ROWS, ['EURUSDm'])).toEqual([]);
    expect(factCheck(['the 09:00 EURUSD buy'], ROWS, ['EURUSD'])).toEqual([]);
  });

  it('reports each problem once and ignores empty input', () => {
    expect(factCheck(['EURUSD again', 'and EURUSD'], ROWS)).toHaveLength(1);
    expect(factCheck([], ROWS)).toEqual([]);
    expect(factCheck(['the 00:55 BTCUSD buy'], [])).toHaveLength(1);
    expect(factCheck([null, undefined, ''], ROWS)).toEqual([]);
  });
});
