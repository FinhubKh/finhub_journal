import { describe, expect, it, vi } from 'vitest';
import { singleFlight } from './singleFlight.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('singleFlight', () => {
  it('runs once per key while a call is pending and gives every caller the same answer', async () => {
    const gate = deferred();
    const fn = vi.fn(() => gate.promise);
    const run = singleFlight(fn);
    const a = run('x');
    const b = run('x');
    expect(fn).toHaveBeenCalledTimes(1);
    gate.resolve({ id: 'x', status: 'ready' });
    expect(await a).toEqual({ id: 'x', status: 'ready' });
    expect(await b).toEqual({ id: 'x', status: 'ready' });
  });

  it('keeps different keys apart', async () => {
    const fn = vi.fn(async (id) => id.toUpperCase());
    const run = singleFlight(fn);
    expect(await Promise.all([run('a'), run('b')])).toEqual(['A', 'B']);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('runs again once the earlier call has settled', async () => {
    const fn = vi.fn(async () => 'ok');
    const run = singleFlight(fn);
    await run('x');
    await run('x');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('shares a failure with everyone waiting, then lets the next call try again', async () => {
    const gate = deferred();
    const fn = vi.fn()
      .mockImplementationOnce(() => gate.promise)
      .mockImplementationOnce(async () => 'second try');
    const run = singleFlight(fn);
    const first = run('x');
    const second = run('x');
    gate.reject(new Error('boom'));
    await expect(first).rejects.toThrow('boom');
    await expect(second).rejects.toThrow('boom');
    expect(await run('x')).toBe('second try');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
