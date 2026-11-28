import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SYMBOL,
  MARKET_SYMBOLS,
  checklistProgress,
  deleteStepPrompt,
  groupStepsBySection,
  isMarketSymbol,
  marketSymbol,
  toggleChecked,
  validateStep,
} from './checklistView.js';

describe('groupStepsBySection', () => {
  it('groups in first-seen section order', () => {
    const steps = [
      { id: 1, section: 'HTF', title: 'Bias' },
      { id: 2, section: 'Entry', title: 'Trigger' },
      { id: 3, section: 'HTF', title: 'Levels' },
    ];
    expect(groupStepsBySection(steps)).toEqual([
      ['HTF', [steps[0], steps[2]]],
      ['Entry', [steps[1]]],
    ]);
    expect(groupStepsBySection(undefined)).toEqual([]);
  });

  it('keeps numeric-looking section names in their original order', () => {
    const steps = [{ id: 1, section: 'B' }, { id: 2, section: '2' }];
    expect(groupStepsBySection(steps).map(([name]) => name)).toEqual(['B', '2']);
  });
});

describe('checklistProgress', () => {
  it('reports percent and completion', () => {
    expect(checklistProgress(0, 0)).toEqual({ pct: 0, complete: false });
    expect(checklistProgress(3, 1)).toEqual({ pct: 33, complete: false });
    expect(checklistProgress(3, 3)).toEqual({ pct: 100, complete: true });
  });
});

describe('toggleChecked', () => {
  it('adds or removes without mutating', () => {
    const start = new Set([1]);
    const on = toggleChecked(start, 2);
    expect([...on.next]).toEqual([1, 2]);
    expect(on.checked).toBe(true);
    const off = toggleChecked(on.next, 1);
    expect([...off.next]).toEqual([2]);
    expect(off.checked).toBe(false);
    expect([...start]).toEqual([1]);
  });
});

describe('validateStep', () => {
  it('trims and requires both fields', () => {
    expect(validateStep({ section: ' HTF ', title: ' Bias ' })).toEqual({ values: { section: 'HTF', title: 'Bias' } });
    expect(validateStep({ section: 'HTF', title: '  ' })).toEqual({ error: 'Please fill in both section and title.' });
    expect(validateStep({})).toEqual({ error: 'Please fill in both section and title.' });
  });
});

describe('deleteStepPrompt', () => {
  it('names the step', () => {
    expect(deleteStepPrompt({ title: 'Bias' })).toEqual({
      title: 'Delete checklist step?',
      message: '"Bias" will be removed.',
      confirmLabel: 'Delete',
    });
  });
});

describe('market symbols', () => {
  it('lists six symbols and falls back to the default', () => {
    expect(MARKET_SYMBOLS.map((s) => s.id)).toEqual(['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'NAS100', 'US30']);
    expect(DEFAULT_SYMBOL).toBe('XAUUSD');
    expect(marketSymbol('NAS100').tv).toBe('OANDA:NAS100USD');
    expect(marketSymbol('nope').id).toBe('XAUUSD');
    expect(isMarketSymbol('US30')).toBe(true);
    expect(isMarketSymbol(null)).toBe(false);
  });
});
