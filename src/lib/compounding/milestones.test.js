import { describe, expect, it } from 'vitest';
import { generateMilestones, getNextMilestone } from './milestones.js';

describe('generateMilestones', () => {
  it('mixes standard round numbers with growth steps', () => {
    expect(generateMilestones(20, 1000)).toEqual([20, 50, 100, 125, 250, 500, 1000]);
  });

  it('collapses a target at or below the start', () => {
    expect(generateMilestones(100, 100)).toEqual([100]);
    expect(generateMilestones(100, 50)).toEqual([100, 50]);
  });
});

describe('getNextMilestone', () => {
  it('is the first milestone above the balance', () => {
    const list = generateMilestones(20, 1000);
    expect(getNextMilestone(list, 20)).toBe(50);
    expect(getNextMilestone(list, 260)).toBe(500);
    expect(getNextMilestone(list, 1000)).toBeNull();
  });
});
