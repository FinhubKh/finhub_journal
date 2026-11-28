import { describe, expect, it } from 'vitest';
import { INVESTOR_GUIDE_COPY, INVESTOR_GUIDE_STEPS, guideKeyStep } from './investorGuide.js';

describe('INVESTOR_GUIDE_STEPS', () => {
  it('has four numbered steps ending in done', () => {
    expect(INVESTOR_GUIDE_STEPS.map((s) => [s.n, s.action])).toEqual([[1, 'accounts'], [2, null], [3, 'accounts'], [4, 'done']]);
    expect(INVESTOR_GUIDE_STEPS[1].title).toBe('Find your investor password');
    expect(INVESTOR_GUIDE_COPY.done).toBe('Setup complete — sync anytime with investor password. No EA needed.');
  });
});

describe('guideKeyStep', () => {
  it('maps the arrow keys and Enter', () => {
    expect(guideKeyStep('ArrowRight')).toBe(1);
    expect(guideKeyStep('Enter')).toBe(1);
    expect(guideKeyStep('ArrowLeft')).toBe(-1);
    expect(guideKeyStep('a')).toBe(0);
  });
});
