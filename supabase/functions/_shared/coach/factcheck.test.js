import { describe, expect, it } from 'vitest';
import { factCheck, symbolWords } from './factcheck.js';

// The rows the prompt showed the model (toPromptTrades): local open/close clock times.
const ROWS = [
  { ref: 'T1', open: '2026-12-07 00:55', close: '2026-12-07 01:12', symbol: 'BTCUSD', direction: 'buy' },
  { ref: 'T2', open: '2026-12-06 15:26', close: '2026-12-06 15:33', symbol: 'BTCUSDT', direction: 'sell' },
  { ref: 'T3', open: '2026-12-06 14:00', close: '2026-12-06 14:20', symbol: 'XAUUSDc', direction: 'buy' },
];
const REFS = { refs: ['T1', 'T2', 'T3'] };

describe('factCheck', () => {
  it('flags the invented trade we saw live (a 00:55 BTCUSD buy called "the 21:40 XAUUSD short")', () => {
    const errors = factCheck(['Taking the 21:40 XAUUSD short (T1) resulted in a $6724.13 loss.'], [ROWS[0]], { refs: ['T1'] });
    expect(errors.some((e) => e.includes('21:40 XAUUSD'))).toBe(true);
    expect(errors.some((e) => e.includes('T1'))).toBe(true);
  });

  it('accepts a trade described by its own open or close time, symbol and direction', () => {
    expect(factCheck(['The 00:55 BTCUSD buy cost you most.', 'It closed at the 01:12 BTCUSD buy exit.'], ROWS)).toEqual([]);
    expect(factCheck(['The 15:26 BTCUSDT Sell was clean.', 'the 14:00 XAUUSDc long'], ROWS)).toEqual([]);
  });

  it('matches a symbol with or without the broker suffix, dotted ones included', () => {
    expect(factCheck(['the 14:00 XAUUSD buy', 'Gold (XAUUSD) was your best market.'], ROWS)).toEqual([]);
    const dotted = [{ open: '2026-12-07 21:40', close: null, symbol: 'XAUUSD.r', direction: 'sell' }];
    expect(factCheck(['the 21:40 XAUUSD.r sell'], dotted)).toEqual([]);
    expect(factCheck(['the 21:40 XAUUSD.r buy'], dotted)).toHaveLength(1);
  });

  it('flags a time that no trade of that symbol opened or closed at', () => {
    const [error] = factCheck(['the 09:10 BTCUSD buy'], ROWS);
    expect(error).toContain('09:10 BTCUSD');
  });

  it('flags a direction that does not match the trade at that time', () => {
    const [error] = factCheck(['the 00:55 BTCUSD short'], ROWS);
    expect(error).toContain('was a buy');
  });

  it('checks indices that are in the trade rows', () => {
    const rows = [{ open: '2026-12-07 16:30', close: '2026-12-07 16:45', symbol: 'NAS100', direction: 'buy' }];
    expect(factCheck(['the 16:30 NAS100 buy'], rows)).toEqual([]);
    expect(factCheck(['the 09:00 NAS100 short'], rows)).toHaveLength(1);
  });

  it('flags a symbol that is not in the data, even without a time', () => {
    const [error] = factCheck(['Your EURUSD trades were the weak spot.'], ROWS);
    expect(error).toContain('EURUSD');
  });

  it('pads a one-digit hour', () => {
    const rows = [{ ref: 'T1', open: '2026-12-07 07:05', close: '2026-12-07 07:30', symbol: 'XAUUSD', direction: 'sell' }];
    expect(factCheck(['the 7:05 XAUUSD sell'], rows)).toEqual([]);
  });

  it('leaves times that describe no trade alone (rules, windows, cut-offs, sessions)', () => {
    const texts = [
      'No trades after 21:00.', 'Stop at 2 losses before 10:00 London.', 'NY session was strong.',
      'after 21:00 XAUUSD was choppy', 'Only trade 14:00-16:00 XAUUSD, stop after two losses',
      'Asian 00:30–04:00 XAUUSD sell setups failed', 'held 1:30 XAUUSD', 'your 21:00 XAUUSD trades',
      'at 21:40:15 XAUUSD sell', 'the 00:55 BTCUSD short-term scalp',
    ];
    expect(factCheck(texts, ROWS)).toEqual([]);
  });

  it('does not take ordinary capitalised words or amounts for symbols', () => {
    expect(factCheck(['STOP the FOMO: METHOD over CADENCE, EUROPEAN open, lost USD500, NFP and CPI days, US30'], ROWS)).toEqual([]);
  });

  it('checks Khmer text the same way (symbols and times stay in Latin script)', () => {
    expect(factCheck(['ការជួញដូរ 00:55 BTCUSD buy ខាតច្រើនជាងគេ'], ROWS)).toEqual([]);
    expect(factCheck(['ការជួញដូរ 21:40 XAUUSD short ខាតច្រើន'], [ROWS[0]])).toHaveLength(1);
  });

  it('flags the prompt refs in the text, which belong only in trade_refs, but not T1/T2 targets', () => {
    const [error] = factCheck(['That loss (T3) was avoidable.'], ROWS, REFS);
    expect(error).toContain('T3');
    expect(factCheck(['Hit T1 then T2 targets'], ROWS)).toEqual([]);
  });

  it('accepts other symbols the model was shown (stats, previous focus, notes)', () => {
    expect(factCheck(['EURUSD was flat'], ROWS, { symbols: ['EURUSDm'] })).toEqual([]);
    expect(factCheck(['the 09:00 EURUSD buy'], ROWS, { symbols: ['EURUSD'] })).toEqual([]);
  });

  it('reports each problem once and ignores empty input', () => {
    expect(factCheck(['EURUSD again', 'and EURUSD'], ROWS)).toHaveLength(1);
    expect(factCheck([], ROWS)).toEqual([]);
    expect(factCheck(['the 00:55 BTCUSD buy'], [])).toHaveLength(1);
    expect(factCheck([null, undefined, ''], ROWS)).toEqual([]);
  });

  it('flags grade-criterion contradictions, casual slang, and exclamation marks', () => {
    const passedGrade = {
      grade: 'B',
      criteria: [
        { id: 'expectancy', passed: true, points: 2, max_points: 2 },
        { id: 'streak', passed: false, points: 0, max_points: 1 },
        { id: 'risk', passed: true, points: 1, max_points: 1 },
      ],
    };
    const riskFlip = factCheck(
      ['However, the four losses in a row and a largest loss of $4.42 pull the grade down.'],
      ROWS,
      { grade: passedGrade },
    );
    expect(riskFlip.some((e) => e.includes('risk criterion PASSED'))).toBe(true);

    const doubleFlip = factCheck(
      ['Your biggest loss ($188.24) was more than double your 30-day average loss.'],
      ROWS,
      { grade: passedGrade },
    );
    expect(doubleFlip.some((e) => e.includes('risk criterion PASSED'))).toBe(true);

    const slang = factCheck(['A D grade is tough, bro!'], ROWS);
    expect(slang.some((e) => e.includes('slang'))).toBe(true);
    expect(slang.some((e) => e.includes('exclamation'))).toBe(true);
  });
});

describe('symbolWords', () => {
  it('lists the pair-shaped words in a text once each', () => {
    expect(symbolWords('previous_focus: "Skip GBPJPY this week", notes: GBPJPY, XAUUSDm, METHOD, NAS100')).toEqual(['GBPJPY', 'XAUUSDm']);
    expect(symbolWords(null)).toEqual([]);
  });
});
