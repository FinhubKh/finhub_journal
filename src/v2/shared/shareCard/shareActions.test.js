import { describe, expect, it, vi } from 'vitest';
import { canCopyImage, canShareFile, canShareImages, cardFileName, shareFile } from './shareActions.js';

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

describe('canShareImages', () => {
  class FakeFile {
    constructor(parts, name, opts) { Object.assign(this, { parts, name, type: opts?.type }); }
  }

  it('asks the browser about a stand-in PNG, before any card exists', () => {
    const canShare = vi.fn(() => true);
    expect(canShareImages({ File: FakeFile, navigator: { canShare } })).toBe(true);
    const [{ files }] = canShare.mock.calls[0];
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ name: 'x.png', type: 'image/png' });
  });

  it('is false when the browser cannot share files, has no File, or throws', () => {
    expect(canShareImages({ File: FakeFile, navigator: { canShare: () => false } })).toBe(false);
    expect(canShareImages({ File: FakeFile, navigator: {} })).toBe(false);
    expect(canShareImages({ navigator: { canShare: () => true } })).toBe(false);
    expect(canShareImages({ File: FakeFile, navigator: { canShare: () => { throw new Error('bad'); } } })).toBe(false);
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
