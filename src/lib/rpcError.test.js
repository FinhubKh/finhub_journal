import { describe, expect, it } from 'vitest';
import { isMissingRpcError, responseError, rpcErrorMessage } from './rpcError.js';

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

describe('isMissingRpcError', () => {
  it('spots PostgREST\'s "function not found" (not deployed yet)', () => {
    const body = JSON.stringify({
      code: 'PGRST202',
      message: 'Could not find the function public.change_account_currency(p_account_id, p_to) in the schema cache',
    });
    expect(isMissingRpcError(404, body)).toBe(true);
    expect(isMissingRpcError(404, '{"message":"Could not find the function public.x in the schema cache"}')).toBe(true);
  });

  it('does not mistake other failures for a missing function', () => {
    // A function raising no_data_found (P0002) is also a 404.
    expect(isMissingRpcError(404, '{"code":"P0002","message":"account not found"}')).toBe(false);
    expect(isMissingRpcError(400, '{"code":"P0001","message":"account not found"}')).toBe(false);
    expect(isMissingRpcError(404, '<html>Not found</html>')).toBe(false);
    expect(isMissingRpcError(500, '')).toBe(false);
    expect(isMissingRpcError(404, null)).toBe(false);
  });
});
