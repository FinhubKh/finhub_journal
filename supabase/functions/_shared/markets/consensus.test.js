import { describe, expect, it } from 'vitest';
import { compareReleaseValues, parseReleaseValue } from './consensus.js';

describe('parseReleaseValue', () => {
  it('reads percents, magnitudes, signs and plain numbers', () => {
    expect(parseReleaseValue('0.3%')).toEqual({ value: 0.3, bound: null, kind: 'percent', suffix: '%', decimals: 1 });
    expect(parseReleaseValue('-0.1%')).toMatchObject({ value: -0.1, kind: 'percent' });
    expect(parseReleaseValue('+0.2%')).toMatchObject({ value: 0.2 });
    expect(parseReleaseValue('−0.4%')).toMatchObject({ value: -0.4 }); // Unicode minus
    expect(parseReleaseValue('248K')).toEqual({ value: 248_000, bound: null, kind: 'number', suffix: 'K', decimals: 0 });
    expect(parseReleaseValue('1.25M')).toMatchObject({ value: 1_250_000, suffix: 'M', decimals: 2 });
    expect(parseReleaseValue('-132.5B')).toMatchObject({ value: -132_500_000_000, suffix: 'B', decimals: 1 });
    expect(parseReleaseValue('2.1T')).toMatchObject({ value: 2_100_000_000_000, suffix: 'T' });
    expect(parseReleaseValue('12k')).toMatchObject({ value: 12_000, suffix: 'K' });
    expect(parseReleaseValue('86.0')).toEqual({ value: 86, bound: null, kind: 'number', suffix: '', decimals: 1 });
    expect(parseReleaseValue(' 4.25 % ')).toMatchObject({ value: 4.25, suffix: '%', decimals: 2 });
    expect(parseReleaseValue('1,234.5')).toMatchObject({ value: 1234.5 });
    expect(parseReleaseValue('.5%')).toMatchObject({ value: 0.5, decimals: 1 });
  });

  it('keeps an inequality qualifier as a bound', () => {
    expect(parseReleaseValue('<0.1%')).toMatchObject({ value: 0.1, bound: '<', kind: 'percent' });
    expect(parseReleaseValue('>50.0')).toMatchObject({ value: 50, bound: '>' });
  });

  it('returns null for text that is not a single number', () => {
    for (const text of [null, undefined, '', '  ', '%', 'Hawkish hold', '0.3%%', '1.2.3', '0.3% y/y', '$1.2B', '1,23', '--1', 12]) {
      expect(parseReleaseValue(text), String(text)).toBeNull();
    }
  });
});

describe('compareReleaseValues', () => {
  it('compares a prediction with the consensus in the same units', () => {
    expect(compareReleaseValues('0.3%', '0.2%')).toBe('above');
    expect(compareReleaseValues('0.1%', '0.2%')).toBe('below');
    expect(compareReleaseValues('-0.2%', '-0.1%')).toBe('below');
    expect(compareReleaseValues('-0.1%', '-0.1%')).toBe('in_line');
    expect(compareReleaseValues('0.30%', '0.3%')).toBe('in_line');
    expect(compareReleaseValues('255K', '248K')).toBe('above');
    expect(compareReleaseValues('0.25M', '248K')).toBe('above');
    expect(compareReleaseValues('0.248M', '248K')).toBe('in_line');
    expect(compareReleaseValues('-130.0B', '-132.5B')).toBe('above');
    expect(compareReleaseValues('86.2', '86.0')).toBe('above');
  });

  it('treats identical text as in line even when it is not a number', () => {
    expect(compareReleaseValues('Hawkish hold', ' hawkish  hold ')).toBe('in_line');
  });

  it('handles inequality forecasts only when the order is certain', () => {
    expect(compareReleaseValues('<0.1%', '<0.1%')).toBe('in_line');
    expect(compareReleaseValues('0.3%', '<0.1%')).toBe('above');
    expect(compareReleaseValues('0.1%', '<0.1%')).toBe('above');
    expect(compareReleaseValues('<0.1%', '0.2%')).toBe('below');
    expect(compareReleaseValues('0.0%', '<0.1%')).toBeNull();
    expect(compareReleaseValues('-0.2%', '<0.1%')).toBeNull();
    expect(compareReleaseValues('<0.2%', '<0.1%')).toBeNull();
    expect(compareReleaseValues('40.0', '>50.0')).toBe('below');
  });

  it('returns null when the values are not comparable numbers', () => {
    expect(compareReleaseValues('0.3', '0.2%')).toBeNull();
    expect(compareReleaseValues('0.3%', '248K')).toBeNull();
    expect(compareReleaseValues('Higher', '0.2%')).toBeNull();
    expect(compareReleaseValues('0.3%', null)).toBeNull();
    expect(compareReleaseValues(null, '0.3%')).toBeNull();
    expect(compareReleaseValues('', '')).toBeNull();
  });
});
