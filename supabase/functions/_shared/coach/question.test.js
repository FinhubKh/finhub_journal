import { describe, expect, it } from 'vitest';
import { parseQuestion } from './question.js';

const today = '2026-12-11'; // a Friday
const symbols = ['XAUUSD.m', 'EURUSD', 'US30'];

describe('parseQuestion', () => {
  it('reads an ISO date', () => {
    expect(parseQuestion('what went wrong on 2026-12-08?', { today, symbols }).range).toEqual({ from: '2026-12-08', to: '2026-12-08' });
  });

  it('reads today and yesterday in English and Khmer', () => {
    expect(parseQuestion('how was today', { today, symbols }).range).toEqual({ from: today, to: today });
    expect(parseQuestion('ថ្ងៃនេះ យ៉ាងម៉េច', { today, symbols }).range).toEqual({ from: today, to: today });
    expect(parseQuestion('yesterday?', { today, symbols }).range).toEqual({ from: '2026-12-10', to: '2026-12-10' });
    expect(parseQuestion('ម្សិលមិញ', { today, symbols }).range).toEqual({ from: '2026-12-10', to: '2026-12-10' });
  });

  it('reads this week and last week (Monday-based)', () => {
    expect(parseQuestion('this week so far', { today, symbols }).range).toEqual({ from: '2026-12-07', to: today });
    expect(parseQuestion('compare last week', { today, symbols }).range).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });

  it('reads a weekday name as its most recent occurrence', () => {
    expect(parseQuestion('my trades on Tuesday', { today, symbols }).range).toEqual({ from: '2026-12-08', to: '2026-12-08' });
    expect(parseQuestion('what about fri', { today, symbols }).range).toEqual({ from: today, to: today });
  });

  it('does not read weekdays inside other words', () => {
    expect(parseQuestion('I was satisfied this month', { today, symbols }).range).toBeNull();
  });

  it('does not read ordinary words as weekday abbreviations', () => {
    const sat = parseQuestion('I sat out gold', { today, symbols });
    expect(sat.range).toBeNull();
    expect(sat.symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion("c'mon, what happened", { today, symbols }).range).toBeNull();
    expect(parseQuestion('we did sun and wed things', { today, symbols }).range).toBeNull();
  });

  it('reads "last <weekday>" as a week back when it is that weekday today', () => {
    expect(parseQuestion('last friday', { today, symbols }).range).toEqual({ from: '2026-12-04', to: '2026-12-04' });
    expect(parseQuestion('friday', { today, symbols }).range).toEqual({ from: today, to: today });
    expect(parseQuestion('last tuesday', { today, symbols }).range).toEqual({ from: '2026-12-08', to: '2026-12-08' });
  });

  it('ignores impossible ISO dates', () => {
    expect(parseQuestion('what happened on 2026-02-30', { today, symbols }).range).toBeNull();
    expect(parseQuestion('2026-13-45', { today, symbols }).range).toBeNull();
    expect(parseQuestion('2026-02-30 but yesterday', { today, symbols }).range).toEqual({ from: '2026-12-10', to: '2026-12-10' });
  });

  it('reads both Khmer spellings of week, and the word for week', () => {
    const lastTa = 'សប្តាហ៍មុន';
    const thisTa = 'សប្តាហ៍នេះ';
    const lastDa = lastTa.replace('\u178F', '\u178A');
    const thisDa = thisTa.replace('\u178F', '\u178A');
    expect(lastDa).not.toBe(lastTa);
    const last = { from: '2026-11-30', to: '2026-12-06' };
    const current = { from: '2026-12-07', to: today };
    expect(parseQuestion(lastTa, { today, symbols }).range).toEqual(last);
    expect(parseQuestion(lastDa, { today, symbols }).range).toEqual(last);
    expect(parseQuestion('អាទិត្យមុន', { today, symbols }).range).toEqual(last);
    expect(parseQuestion(thisTa, { today, symbols }).range).toEqual(current);
    expect(parseQuestion(thisDa, { today, symbols }).range).toEqual(current);
    expect(parseQuestion('អាទិត្យនេះ', { today, symbols }).range).toEqual(current);
  });

  it('finds account symbols, ignoring broker suffixes, and gold/silver aliases', () => {
    expect(parseQuestion('xauusd entries', { today, symbols }).symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion('why do I lose on gold', { today, symbols }).symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion('EURUSD and us30', { today, symbols }).symbols).toEqual(['EURUSD', 'US30']);
    expect(parseQuestion('anything', { today, symbols }).symbols).toEqual([]);
  });

  it('matches whole tokens only, never substrings', () => {
    const short = ['ETH', 'OIL'];
    expect(parseQuestion('something is spoiling my week', { today, symbols: short }).symbols).toEqual([]);
    expect(parseQuestion('my eth and oil trades', { today, symbols: short }).symbols).toEqual(['ETH', 'OIL']);
    expect(parseQuestion('marigold golden', { today, symbols }).symbols).toEqual([]);
  });

  it('joins adjacent tokens, so a slash or space inside a pair still matches', () => {
    expect(parseQuestion('how is eur/usd doing', { today, symbols }).symbols).toEqual(['EURUSD']);
    expect(parseQuestion('EUR USD entries', { today, symbols }).symbols).toEqual(['EURUSD']);
    expect(parseQuestion('us 30 please', { today, symbols }).symbols).toEqual(['US30']);
  });

  it('matches the 3-letter base of a 6-letter pair, and typed broker suffixes', () => {
    const crypto = ['BTCUSDT', 'XAUUSD.m', 'EURUSD', 'USDJPY'];
    expect(parseQuestion('xau trades', { today, symbols: crypto }).symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion('why do I lose on btc', { today, symbols: crypto }).symbols).toEqual(['BTCUSDT']);
    expect(parseQuestion('btcusdt please', { today, symbols: crypto }).symbols).toEqual(['BTCUSDT']);
    expect(parseQuestion('XAUUSD.m entries', { today, symbols: crypto }).symbols).toEqual(['XAUUSD.m']);
  });

  it('does not treat the word "usd" as the base of USDJPY', () => {
    const pairs = ['USDJPY', 'XAUUSD'];
    expect(parseQuestion('I lost 50 usd today', { today, symbols: pairs }).symbols).toEqual([]);
    expect(parseQuestion('usdjpy today', { today, symbols: pairs }).symbols).toEqual(['USDJPY']);
  });

  it('keeps the gold, silver and Khmer gold aliases', () => {
    const metals = ['XAUUSD', 'XAGUSD', 'EURUSD'];
    expect(parseQuestion('gold', { today, symbols: metals }).symbols).toEqual(['XAUUSD']);
    expect(parseQuestion('Silver trades', { today, symbols: metals }).symbols).toEqual(['XAGUSD']);
    expect(parseQuestion('មាស', { today, symbols: metals }).symbols).toEqual(['XAUUSD']);
  });
});
