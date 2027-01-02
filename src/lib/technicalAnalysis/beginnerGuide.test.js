import { describe, expect, it } from 'vitest';
import {
  ATR_GUIDE_STEPS,
  GUIDE_STORAGE_KEYS,
  SESSIONS_GUIDE_STEPS,
  createGuideState,
  guideKeyAction,
  isGuideSeen,
  markGuideSeen,
  placeTourCard,
  reduceGuide,
  shouldAutoOpenGuide,
} from './beginnerGuide.js';

function memoryStorage(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

function throwingStorage() {
  return {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
}

describe('guide steps', () => {
  it('gives ATR beginner steps that point at real page targets', () => {
    expect(ATR_GUIDE_STEPS.length).toBeGreaterThanOrEqual(6);
    for (const step of ATR_GUIDE_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.target).toMatch(/^\[data-guide="/);
    }
    expect(ATR_GUIDE_STEPS[0].target).toBe('[data-guide="pair"]');
    expect(ATR_GUIDE_STEPS.some((s) => s.body.toLowerCase().includes('atr'))).toBe(true);
  });

  it('gives Sessions beginner steps that point at real page targets', () => {
    expect(SESSIONS_GUIDE_STEPS.length).toBeGreaterThanOrEqual(6);
    for (const step of SESSIONS_GUIDE_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.target).toMatch(/^\[data-guide="/);
    }
    expect(SESSIONS_GUIDE_STEPS[0].target).toBe('[data-guide="pair"]');
    expect(SESSIONS_GUIDE_STEPS.at(-1).title.toLowerCase()).toContain('clock');
  });

  it('keeps the wording free of formulas and jargon dumps', () => {
    const text = [...ATR_GUIDE_STEPS, ...SESSIONS_GUIDE_STEPS]
      .map((s) => `${s.title} ${s.body}`)
      .join(' ')
      .toLowerCase();
    expect(text).not.toMatch(/wilder|percentile|formula/);
  });
});

describe('guide memory', () => {
  it('treats a missing key as unseen so the card can auto-open', () => {
    const storage = memoryStorage();
    expect(isGuideSeen('atr', storage)).toBe(false);
    expect(shouldAutoOpenGuide('atr', storage)).toBe(true);
  });

  it('marks ATR seen without hiding the Sessions guide', () => {
    const storage = memoryStorage();
    markGuideSeen('atr', storage);
    expect(storage.getItem(GUIDE_STORAGE_KEYS.atr)).toBe('1');
    expect(isGuideSeen('atr', storage)).toBe(true);
    expect(isGuideSeen('sessions', storage)).toBe(false);
    expect(shouldAutoOpenGuide('sessions', storage)).toBe(true);
  });

  it('does not throw when storage is blocked', () => {
    const storage = throwingStorage();
    expect(isGuideSeen('atr', storage)).toBe(false);
    expect(() => markGuideSeen('sessions', storage)).not.toThrow();
    expect(shouldAutoOpenGuide('sessions', storage)).toBe(true);
  });
});

describe('guideKeyAction', () => {
  it('maps next, back, and skip keys', () => {
    expect(guideKeyAction('ArrowRight')).toBe('next');
    expect(guideKeyAction('Enter')).toBe('next');
    expect(guideKeyAction('ArrowLeft')).toBe('back');
    expect(guideKeyAction('Escape')).toBe('skip');
    expect(guideKeyAction('a')).toBe(null);
  });

  it('leaves Enter to a focused button', () => {
    expect(guideKeyAction('Enter', { tagName: 'BUTTON' })).toBe(null);
  });

  it('ignores keys while the user is typing', () => {
    expect(guideKeyAction('ArrowRight', { tagName: 'INPUT' })).toBe(null);
    expect(guideKeyAction('Escape', { tagName: 'TEXTAREA' })).toBe(null);
    expect(guideKeyAction('Enter', { tagName: 'SELECT' })).toBe(null);
    expect(guideKeyAction('ArrowLeft', { isContentEditable: true })).toBe(null);
  });
});

describe('reduceGuide', () => {
  it('opens on first visit at step 1', () => {
    const state = createGuideState({ seen: false });
    expect(state.open).toBe(true);
    expect(state.index).toBe(0);
  });

  it('stays closed when the page was already seen', () => {
    const state = createGuideState({ seen: true });
    expect(state.open).toBe(false);
  });

  it('moves next and back, and stays on the ends', () => {
    let state = createGuideState({ seen: false });
    state = reduceGuide(state, { type: 'next' });
    expect(state.index).toBe(1);
    expect(state.direction).toBe(1);
    state = reduceGuide(state, { type: 'back' });
    expect(state.index).toBe(0);
    expect(state.direction).toBe(-1);
    state = reduceGuide(state, { type: 'back' });
    expect(state.index).toBe(0);
  });

  it('closes and marks seen on skip', () => {
    let state = createGuideState({ seen: false });
    state = reduceGuide(state, { type: 'skip' });
    expect(state.open).toBe(false);
    expect(state.seen).toBe(true);
  });

  it('closes and marks seen on done from the last step', () => {
    let state = createGuideState({ seen: false, total: 6 });
    for (let i = 0; i < 5; i += 1) state = reduceGuide(state, { type: 'next' });
    expect(state.index).toBe(5);
    state = reduceGuide(state, { type: 'next' });
    expect(state.open).toBe(false);
    expect(state.seen).toBe(true);
  });

  it('reopens at step 1 without clearing seen until skip or done', () => {
    let state = createGuideState({ seen: true });
    state = reduceGuide(state, { type: 'reopen' });
    expect(state.open).toBe(true);
    expect(state.index).toBe(0);
    expect(state.seen).toBe(true);
  });
});

describe('placeTourCard', () => {
  const card = { width: 340, height: 200 };
  const view = { width: 1000, height: 700 };

  it('sits below the target when there is room', () => {
    const box = placeTourCard({ top: 50, bottom: 100, left: 300, width: 200 }, card, view);
    expect(box.placement).toBe('bottom');
    expect(box.top).toBeGreaterThan(100);
  });

  it('stays on screen for a target taller than the viewport', () => {
    const box = placeTourCard({ top: -100, bottom: 900, left: 0, width: 1000 }, card, view);
    expect(box.top).toBeGreaterThanOrEqual(12);
    expect(box.top + 200).toBeLessThanOrEqual(700);
  });
});
