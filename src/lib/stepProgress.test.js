import { describe, expect, it } from 'vitest';
import { stepMove, stepProgress } from './stepProgress.js';

describe('stepProgress', () => {
  it('labels the step and rounds the percentage', () => {
    expect(stepProgress(0, 5)).toEqual({ label: 'Step 1 of 5', percent: '20%' });
    expect(stepProgress(1, 3)).toEqual({ label: 'Step 2 of 3', percent: '67%' });
    expect(stepProgress(3, 4)).toEqual({ label: 'Step 4 of 4', percent: '100%' });
  });

  it('survives an empty list', () => {
    expect(stepProgress(0, 0)).toEqual({ label: 'Step 1 of 0', percent: '0%' });
  });
});

describe('stepMove', () => {
  it('moves forward and back', () => {
    expect(stepMove(0, 1, 4)).toEqual({ index: 1, direction: 1 });
    expect(stepMove(3, 0, 4)).toEqual({ index: 0, direction: -1 });
  });

  it('ignores the current step and out-of-range steps', () => {
    expect(stepMove(2, 2, 4)).toBeNull();
    expect(stepMove(0, -1, 4)).toBeNull();
    expect(stepMove(3, 4, 4)).toBeNull();
  });
});
