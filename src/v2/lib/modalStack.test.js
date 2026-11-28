import { describe, expect, it } from 'vitest';
import { createModalStack } from './modalStack.js';

describe('createModalStack', () => {
  it('tracks the top modal', () => {
    const stack = createModalStack();
    const a = {};
    const b = {};
    expect(stack.isTop(a)).toBe(false);
    stack.push(a);
    expect(stack.isTop(a)).toBe(true);
    stack.push(b);
    expect(stack.isTop(a)).toBe(false);
    expect(stack.isTop(b)).toBe(true);
    stack.remove(b);
    expect(stack.isTop(a)).toBe(true);
    expect(stack.size()).toBe(1);
  });

  it('removes an inner modal that closes out of order', () => {
    const stack = createModalStack();
    const a = {};
    const b = {};
    stack.push(a);
    stack.push(b);
    stack.remove(a);
    expect(stack.isTop(b)).toBe(true);
    stack.remove(a);
    expect(stack.size()).toBe(1);
  });
});
