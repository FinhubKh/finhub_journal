import { describe, expect, it } from 'vitest';
import { isAllowedOrigin } from './_cors.js';

describe('isAllowedOrigin', () => {
  it('allows the production desk origin', () => {
    expect(isAllowedOrigin('https://desk.finhubkh.com', { production: true })).toBe(true);
  });

  it('rejects localhost in production', () => {
    expect(isAllowedOrigin('http://localhost:5173', { production: true })).toBe(false);
  });

  it('allows localhost outside production', () => {
    expect(isAllowedOrigin('http://localhost:5173', { production: false })).toBe(true);
  });
});
