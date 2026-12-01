import { describe, expect, it } from 'vitest';
import { eaExtension, eaPath, fmtFileSize, pickEaFile, safeEaFileName, validateEaFile } from './strategyEa.js';

describe('validateEaFile', () => {
  it('accepts MT5 and MT4 EA files', () => {
    for (const name of ['a.ex5', 'b.MQ5', 'c.ex4', 'd.mq4']) {
      expect(() => validateEaFile({ name, size: 100 })).not.toThrow();
    }
  });

  it('rejects other types, empty and oversized files', () => {
    expect(() => validateEaFile({ name: 'report.html', size: 100 })).toThrow(/Expert Advisor/);
    expect(() => validateEaFile({ name: 'ea', size: 100 })).toThrow(/Expert Advisor/);
    expect(() => validateEaFile({ name: 'a.ex5', size: 0 })).toThrow(/empty/);
    expect(() => validateEaFile({ name: 'a.ex5', size: 11 * 1024 * 1024 })).toThrow(/10 MB/);
    expect(() => validateEaFile(null)).toThrow(/No file/);
  });
});

describe('safeEaFileName', () => {
  it('keeps the extension and strips unsafe characters', () => {
    expect(safeEaFileName('My EA v2 (final).ex5')).toBe('My_EA_v2_final.ex5');
    expect(safeEaFileName('../../etc/passwd.mq5')).toBe('etc_passwd.mq5');
    expect(safeEaFileName('ស្វ័យប្រវត្តិ.EX5')).toBe('expert-advisor.ex5');
  });

  it('builds the path under the user and strategy folders', () => {
    expect(eaPath('u1', 'b1', 'Grid Bot.ex5')).toBe('u1/b1/Grid_Bot.ex5');
    expect(eaExtension('x.Ex4')).toBe('ex4');
  });
});

describe('pickEaFile', () => {
  it('returns the newest EA and skips folder placeholders', () => {
    const picked = pickEaFile([
      { id: null, name: '.emptyFolderPlaceholder' },
      { id: '1', name: 'old.ex5', updated_at: '2026-11-01T00:00:00Z', metadata: { size: 10 } },
      { id: '2', name: 'new.mq5', updated_at: '2026-12-01T00:00:00Z', metadata: { size: 2048 } },
    ], 'u1/b1');
    expect(picked).toEqual({ name: 'new.mq5', path: 'u1/b1/new.mq5', size: 2048, updatedAt: '2026-12-01T00:00:00Z' });
  });

  it('returns null when there is no EA', () => {
    expect(pickEaFile([], 'u/b')).toBeNull();
    expect(pickEaFile(null, 'u/b')).toBeNull();
  });
});

describe('fmtFileSize', () => {
  it('formats bytes', () => {
    expect(fmtFileSize(512)).toBe('512 B');
    expect(fmtFileSize(340 * 1024)).toBe('340 KB');
    expect(fmtFileSize(1.25 * 1024 * 1024)).toBe('1.3 MB');
  });
});
