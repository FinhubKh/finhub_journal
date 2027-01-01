import { describe, expect, it } from 'vitest';
import { filterCommands, groupCommands } from './commandPaletteModel';
import { ALL_DESTINATIONS, ALL_NAV, MOBILE_DOCK_IDS, NAV_SECTIONS } from './nav';

describe('commandPaletteModel', () => {
  const sample = [
    { id: '1', category: 'Pages', label: 'Manual Replay', group: 'Strategy Lab', keywords: 'execution strategy lab manual replay' },
    { id: '2', category: 'Pages', label: 'Copy Trader', group: 'Trade Terminal', keywords: 'execution trade terminal copy trader' },
    { id: '3', category: 'Accounts', label: 'Exness Live', group: 'MT5', keywords: 'account switch exness live mt5' },
    { id: '4', category: 'Actions', label: 'Switch to Light mode', group: 'Appearance', keywords: 'theme dark light mode' },
  ];

  it('returns all items unchanged when query is blank', () => {
    expect(filterCommands(sample, '')).toEqual(sample);
    expect(filterCommands(sample, '   ')).toEqual(sample);
  });

  it('ranks prefix label matches ahead of substring and keyword matches', () => {
    const items = [
      { id: 'kw', category: 'Pages', label: 'Overview', group: 'Journal', keywords: 'copy' },
      { id: 'sub', category: 'Pages', label: 'Auto Copy', group: 'Terminal', keywords: '' },
      { id: 'pre', category: 'Pages', label: 'Copy Trader', group: 'Terminal', keywords: '' },
    ];
    expect(filterCommands(items, 'copy').map((i) => i.id)).toEqual(['pre', 'sub', 'kw']);
  });

  it('supports multi-token queries across label, group, and keywords', () => {
    expect(filterCommands(sample, 'exness mt5').map((i) => i.id)).toEqual(['3']);
    expect(filterCommands(sample, 'dark theme').map((i) => i.id)).toEqual(['4']);
    expect(filterCommands(sample, 'nonexistent')).toEqual([]);
  });

  it('groups items preserving category order', () => {
    const groups = groupCommands(sample);
    expect(groups.map((g) => g.category)).toEqual(['Pages', 'Accounts', 'Actions']);
    expect(groups[0].items).toHaveLength(2);
  });
});

describe('nav sections and destinations', () => {
  it('covers every top-level ALL_NAV item exactly once across NAV_SECTIONS', () => {
    const sectionIds = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.id));
    expect(new Set(sectionIds).size).toBe(ALL_NAV.length);
    for (const item of ALL_NAV) {
      expect(sectionIds).toContain(item.id);
    }
  });

  it('keeps exactly 4 primary slots in MOBILE_DOCK_IDS (5th is More)', () => {
    expect(MOBILE_DOCK_IDS).toHaveLength(4);
    for (const id of MOBILE_DOCK_IDS) {
      expect(ALL_NAV.some((item) => item.id === id)).toBe(true);
    }
  });

  it('flattens child routes into ALL_DESTINATIONS for ⌘K search', () => {
    const ids = ALL_DESTINATIONS.map((d) => d.id);
    expect(ids).toContain('technical-atr');
    expect(ids).toContain('strategy-lab-replay');
    expect(ids).toContain('terminal-copy');
    expect(ids).toContain('charts');
    expect(ids).toContain('terminal-accounts');
  });
});
