import { describe, expect, it } from 'vitest';
import { DRAW_ERROR, LOAD_ERROR, NO_ACCOUNT_MESSAGE, cardStatus, currentRender } from './cardStatus.js';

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

describe('currentRender', () => {
  const text = { heading: 'Daily P&L' };
  const background = { type: 'preset', preset: 'violet' };
  const rendered = { blob: 'png', text, background };

  it('gives the PNG while the text and background it was drawn from are the current ones', () => {
    expect(currentRender(rendered, text, background)).toBe('png');
  });

  it('gives nothing as soon as the background changes, before any effect has run', () => {
    expect(currentRender(rendered, text, { type: 'photo', dataUrl: 'data:image/jpeg;base64,AAAA' })).toBe(null);
    // Same values, but a new object: a new choice, so the old PNG is not trusted.
    expect(currentRender(rendered, text, { ...background })).toBe(null);
  });

  it('gives nothing as soon as the text changes (a toggle, another account, a new fetch)', () => {
    expect(currentRender(rendered, { ...text }, background)).toBe(null);
    expect(currentRender(rendered, null, background)).toBe(null);
  });

  it('gives nothing when there is no render yet, or no card text at all', () => {
    expect(currentRender(null, text, background)).toBe(null);
    expect(currentRender({ blob: 'png', text: null, background }, null, background)).toBe(null);
  });
});
