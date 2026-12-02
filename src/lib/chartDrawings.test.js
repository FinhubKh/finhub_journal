import { describe, expect, it } from 'vitest';
import { drawingsKey, serializeOverlay } from './chartDrawings.js';

describe('chartDrawings', () => {
  it('keys drawings by symbol and interval', () => {
    expect(drawingsKey('XAUUSD', '15m')).toBe('finhub:v2:chart-drawings:XAUUSD:15m');
  });

  it('keeps only persistable overlay fields', () => {
    expect(serializeOverlay({
      id: 'a1',
      name: 'segment',
      groupId: 'drawings',
      points: [{ timestamp: 1, value: 2 }],
      lock: false,
      onDrawEnd: () => true,
    })).toEqual({
      id: 'a1',
      name: 'segment',
      groupId: 'drawings',
      points: [{ timestamp: 1, value: 2, dataIndex: undefined }],
      lock: false,
      visible: true,
      styles: undefined,
      extendData: undefined,
    });
    expect(serializeOverlay({ name: 'segment', points: [] })).toBeNull();
  });
});
