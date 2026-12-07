import { describe, expect, it, vi } from 'vitest';
import { canCopyImage, canShareFile, cardFileName, shareFile } from './shareActions.js';

describe('capabilities', () => {
  it('copies only when ClipboardItem and clipboard.write exist', () => {
    expect(canCopyImage({ ClipboardItem: function ClipboardItem() {}, navigator: { clipboard: { write() {} } } })).toBe(true);
    expect(canCopyImage({ navigator: { clipboard: { write() {} } } })).toBe(false);
    expect(canCopyImage({ ClipboardItem: function ClipboardItem() {}, navigator: {} })).toBe(false);
  });

  it('shares only when the browser says it can share this file', () => {
    const file = { name: 'x.png' };
    expect(canShareFile(file, { navigator: { canShare: () => true } })).toBe(true);
    expect(canShareFile(file, { navigator: { canShare: () => false } })).toBe(false);
    expect(canShareFile(file, { navigator: {} })).toBe(false);
    expect(canShareFile(null, { navigator: { canShare: () => true } })).toBe(false);
    expect(canShareFile(file, { navigator: { canShare: () => { throw new Error('bad'); } } })).toBe(false);
  });
});

describe('shareFile', () => {
  it('returns "cancelled" when the user closes the share sheet', async () => {
    const env = { navigator: { share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })) } };
    await expect(shareFile({ name: 'x.png' }, env)).resolves.toBe('cancelled');
  });

  it('rethrows real failures', async () => {
    const env = { navigator: { share: vi.fn().mockRejectedValue(new Error('boom')) } };
    await expect(shareFile({ name: 'x.png' }, env)).rejects.toThrow('boom');
  });
});

describe('cardFileName', () => {
  it('names the file by kind and date', () => {
    expect(cardFileName('day', '2026-11-10')).toBe('finhubkh-day-2026-11-10.png');
    expect(cardFileName('position', null)).toBe('finhubkh-position.png');
  });
});
