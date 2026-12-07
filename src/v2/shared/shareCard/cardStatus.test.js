import { describe, expect, it } from 'vitest';
import { DRAW_ERROR, LOAD_ERROR, NO_ACCOUNT_MESSAGE, cardStatus } from './cardStatus.js';

const BASE = { needsAccount: true, accountId: 'a', loading: false, loadError: false, drawError: false, hasBlob: true };

describe('cardStatus', () => {
  it('is ready once the PNG exists and nothing is loading or wrong', () => {
    expect(cardStatus(BASE)).toEqual({ message: null, retry: null, ready: true });
  });

  it('is not ready without a PNG, or while a card is loading', () => {
    expect(cardStatus({ ...BASE, hasBlob: false }).ready).toBe(false);
    // A render of the previous account's card may still be around while the next one loads.
    expect(cardStatus({ ...BASE, loading: true }).ready).toBe(false);
  });

  it('explains a missing account without offering Retry', () => {
    expect(cardStatus({ ...BASE, accountId: null })).toEqual({ message: NO_ACCOUNT_MESSAGE, retry: null, ready: false });
  });

  it('does not need an account for a trade card', () => {
    expect(cardStatus({ ...BASE, needsAccount: false, accountId: null }).message).toBe(null);
  });

  it('offers Retry for a load error and for a draw error', () => {
    expect(cardStatus({ ...BASE, loadError: true })).toEqual({ message: LOAD_ERROR, retry: 'load', ready: false });
    expect(cardStatus({ ...BASE, drawError: true })).toEqual({ message: DRAW_ERROR, retry: 'draw', ready: false });
  });

  it('puts a load error before a draw error', () => {
    expect(cardStatus({ ...BASE, loadError: true, drawError: true }).retry).toBe('load');
  });

  it('puts the missing account before any error', () => {
    expect(cardStatus({ ...BASE, accountId: null, loadError: true }).retry).toBe(null);
  });
});
