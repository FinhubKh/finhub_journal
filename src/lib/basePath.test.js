import { describe, expect, it } from 'vitest';
import { V2_BASE, V2_HOME, joinBase, stripBase } from './basePath.js';

describe('V2_BASE', () => {
  it('is /v2', () => {
    expect(V2_BASE).toBe('/v2');
  });

  it('opens the new design on the v2 Overview', () => {
    expect(V2_HOME).toBe('/v2/dashboard/overview');
  });
});

describe('joinBase', () => {
  it('returns the path untouched when there is no base (classic)', () => {
    expect(joinBase('', '/login')).toBe('/login');
    expect(joinBase('', '/')).toBe('/');
  });

  it('prefixes the base', () => {
    expect(joinBase('/v2', '/login')).toBe('/v2/login');
    expect(joinBase('/v2', '/dashboard/accounts/42')).toBe('/v2/dashboard/accounts/42');
  });

  it('keeps query strings', () => {
    expect(joinBase('/v2', '/dashboard/accounts?add=1')).toBe('/v2/dashboard/accounts?add=1');
  });

  it('maps the root to the bare base', () => {
    expect(joinBase('/v2', '/')).toBe('/v2');
    expect(joinBase('/v2', '')).toBe('/v2');
  });

  it('adds a missing leading slash', () => {
    expect(joinBase('/v2', 'login')).toBe('/v2/login');
  });
});

describe('stripBase', () => {
  it('removes the base prefix', () => {
    expect(stripBase('/v2', '/v2/dashboard/log')).toBe('/dashboard/log');
  });

  it('maps the bare base to the root', () => {
    expect(stripBase('/v2', '/v2')).toBe('/');
  });

  it('leaves unrelated paths alone', () => {
    expect(stripBase('/v2', '/v20/x')).toBe('/v20/x');
    expect(stripBase('', '/login')).toBe('/login');
  });
});
