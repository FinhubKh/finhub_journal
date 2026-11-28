import { describe, expect, it } from 'vitest';
import { indicatorRows, observationStart, shiftMonths, transformObservations } from './transforms.js';

describe('observationStart', () => {
  it('starts eleven years back', () => {
    expect(observationStart(new Date('2026-11-28T00:00:00Z'))).toBe('2015-01-01');
  });
});

describe('shiftMonths', () => {
  it('moves across year boundaries', () => {
    expect(shiftMonths('2026-01-01', -3)).toBe('2025-10-01');
    expect(shiftMonths('2026-10-01', -12)).toBe('2025-10-01');
    expect(shiftMonths('2026-11-01', 2)).toBe('2027-01-01');
  });
});

describe('transformObservations', () => {
  it('level keeps the value', () => {
    expect(transformObservations([{ date: '2026-07-01', value: 0.74498 }], 'level')).toEqual([{ period: '2026-07-01', value: 0.745 }]);
  });

  it('yoy compares with the same month a year earlier', () => {
    const points = [
      { date: '2025-09-01', value: 300 },
      { date: '2025-10-01', value: 327.5 },
      { date: '2026-09-01', value: 309 },
      { date: '2026-10-01', value: 337.476 },
    ];
    expect(transformObservations(points, 'yoy')).toEqual([
      { period: '2026-09-01', value: 3 },
      { period: '2026-10-01', value: 3.0461 },
    ]);
  });

  it('qoq compares with the previous quarter', () => {
    const points = [
      { date: '2026-01-01', value: 24000 },
      { date: '2026-04-01', value: 24240 },
      { date: '2026-07-01', value: 24665.201 },
    ];
    expect(transformObservations(points, 'qoq')).toEqual([
      { period: '2026-04-01', value: 1 },
      { period: '2026-07-01', value: 1.7541 },
    ]);
  });

  it('monthly_last keeps the last daily value of each month', () => {
    const points = [
      { date: '2026-09-30', value: 4.25 },
      { date: '2026-10-29', value: 4.25 },
      { date: '2026-10-30', value: 4 },
      { date: '2026-11-27', value: 4 },
    ];
    expect(transformObservations(points, 'monthly_last')).toEqual([
      { period: '2026-09-01', value: 4.25 },
      { period: '2026-10-01', value: 4 },
      { period: '2026-11-01', value: 4 },
    ]);
  });

  it('rejects unknown transforms', () => {
    expect(() => transformObservations([], 'mom')).toThrow('unknown transform "mom"');
  });
});

describe('indicatorRows', () => {
  const entry = { currency: 'USD', indicator: 'unemployment', transform: 'level' };

  it('tags rows with their source', () => {
    expect(indicatorRows(entry, [{ date: '2026-10-01', value: 4.1 }], 'fred:UNRATE')).toEqual([
      { currency: 'USD', indicator: 'unemployment', period: '2026-10-01', value: 4.1, source: 'fred:UNRATE' },
    ]);
  });

  it('throws when nothing is usable', () => {
    expect(() => indicatorRows(entry, [], 'fred:UNRATE')).toThrow('no observations');
    expect(() => indicatorRows({ ...entry, transform: 'yoy' }, [{ date: '2026-10-01', value: 300 }], 'fred:X')).toThrow('no observations');
  });
});
