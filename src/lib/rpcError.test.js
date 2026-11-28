import { describe, expect, it } from 'vitest';
import { responseError, rpcErrorMessage } from './rpcError.js';

describe('rpcErrorMessage', () => {
  it('reads the PostgREST message, else the raw text', () => {
    expect(rpcErrorMessage('{"code":"42501","message":"Admin only"}')).toBe('Admin only');
    expect(rpcErrorMessage('{"code":"42501"}')).toBe('{"code":"42501"}');
    expect(rpcErrorMessage('<html>Bad gateway</html>')).toBe('<html>Bad gateway</html>');
    expect(rpcErrorMessage('')).toBe('');
    expect(rpcErrorMessage(null)).toBe('');
  });
});

describe('responseError', () => {
  it('reads the body once and keeps its message', async () => {
    let reads = 0;
    const res = { text: async () => { reads += 1; return '{"message":"permission denied for table teams"}'; } };
    const err = await responseError(res);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('permission denied for table teams');
    expect(reads).toBe(1);
  });

  it('gives an empty message when the body cannot be read', async () => {
    const err = await responseError({ text: async () => { throw new Error('stream already read'); } });
    expect(err.message).toBe('');
  });
});
