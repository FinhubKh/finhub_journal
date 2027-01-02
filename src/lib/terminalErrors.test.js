import { describe, expect, it } from 'vitest';
import { TERMINAL_EXPIRED, TERMINAL_UNAVAILABLE, cleanExecution, cleanTerminalResponse, terminalErrorKind, terminalErrorMessage } from './terminalErrors.js';

const login = (m, status = 401) => terminalErrorMessage(m, { status, kind: 'login' });

describe('terminalErrorMessage', () => {
  it('hides capacity and server details', () => {
    expect(login('VPS memory is too low (300 MB free) to launch another MT5 terminal slot.', 503)).toBe(TERMINAL_UNAVAILABLE);
    expect(login('Cannot auto-provision MT5 trade slot #5: template not found at C:\\mt5\\base', 503)).toBe(TERMINAL_UNAVAILABLE);
    expect(login('Failed cloning MT5 slot #5 (robocopy exit 8)')).toBe(TERMINAL_UNAVAILABLE);
    expect(login('Trading pool unreachable (All connection attempts failed)', 503)).toBe(TERMINAL_UNAVAILABLE);
  });

  it('replaces unknown login errors', () => {
    for (const m of ['MT5 terminal did not open IPC pipe in time', 'FileNotFoundError: x', 'something odd', '']) {
      expect(login(m)).toMatch(/^Couldn't connect to MT5/);
    }
  });

  it('keeps useful login errors', () => {
    const m = 'MT5 broker rejected login 123 on Exness-MT5Real8 — check your MT5 Login ID, exact Broker Server, and Master Password.';
    expect(login(m)).toBe(m);
    expect(login('MT5 broker rejected login 123: (Invalid account)')).toContain('(Invalid account)');
    expect(login('MT5 broker server not found: raw log line')).toBe('MT5 broker server not found. Check the server name.');
  });

  it('keeps expired sessions recognisable', () => {
    expect(terminalErrorMessage("'Trading session worker disconnected. Please unlock again.'", { status: 401 })).toBe(TERMINAL_EXPIRED);
  });

  it('keeps broker reasons', () => {
    for (const m of ['No money', 'Market closed', 'Invalid stops', 'Volume 0.001 is below broker minimum 0.01', "Symbol 'XAUUSD' not found on broker server Exness-MT5Real8"]) {
      expect(terminalErrorMessage(m, { status: 422, kind: 'order' })).toBe(m);
    }
    expect(terminalErrorMessage('No live quote available for XAUUSD', { status: 502, kind: 'order' })).toBe('No live quote available for XAUUSD');
    expect(terminalErrorMessage('MT5 rejected order (retcode 10019)')).toBe('Order rejected by broker (code 10019).');
  });

  it('hides internal trade errors', () => {
    expect(terminalErrorMessage("order_send failed: (-10004, 'No IPC connection')", { kind: 'order' })).toBe('Something went wrong. Please try again.');
    expect(terminalErrorMessage('Trade worker error: boom', { status: 502, kind: 'order' })).toMatch(/Check your positions/);
    expect(terminalErrorMessage('', { status: 503 })).toBe(TERMINAL_UNAVAILABLE);
  });
});

describe('response cleaning', () => {
  it('classifies paths', () => {
    expect(terminalErrorKind('/session/unlock')).toBe('login');
    expect(terminalErrorKind('/positions/1/close')).toBe('order');
    expect(terminalErrorKind('/symbol-spec?symbol=X')).toBe('trade');
  });

  it('cleans nested errors and leaves the rest', () => {
    const out = cleanTerminalResponse({
      master: { ok: false, error: 'Worker HTTP 500', http_status: 502 },
      copiers: [{ ok: true, error: null }, { last_error: 'MT5 trade worker failed to start', connected: false }],
      watched_masters: [{ last_error: null }],
      recent_events: [{ status: 'error', detail: 'HTTP 502' }, { status: 'placed', detail: 'buy_limit #5' }],
    }, '/copy/orders');
    expect(out.master.error).toMatch(/Check your positions/);
    expect(out.copiers[0]).toEqual({ ok: true, error: null });
    expect(out.copiers[1].last_error).toMatch(/^Couldn't connect/);
    expect(out.watched_masters[0].last_error).toBeNull();
    expect(out.recent_events[0].detail).not.toMatch(/HTTP/);
    expect(out.recent_events[1].detail).toBe('buy_limit #5');
    expect(cleanExecution({ error: 'Requote' }).error).toBe('Requote');
  });
});
