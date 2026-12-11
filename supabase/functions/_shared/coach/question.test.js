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

  it('finds account symbols, ignoring broker suffixes, and gold/silver aliases', () => {
    expect(parseQuestion('xauusd entries', { today, symbols }).symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion('why do I lose on gold', { today, symbols }).symbols).toEqual(['XAUUSD.m']);
    expect(parseQuestion('EURUSD and us30', { today, symbols }).symbols).toEqual(['EURUSD', 'US30']);
    expect(parseQuestion('anything', { today, symbols }).symbols).toEqual([]);
  });
});
