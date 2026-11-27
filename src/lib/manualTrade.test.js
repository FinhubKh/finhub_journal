import { describe, expect, it } from 'vitest';
import {
  MANUAL_RESULT_OPTIONS,
  MANUAL_TRADE_COPY,
  accountOptions,
  addPendingScreenshots,
  buildManualTrade,
  manualPnlField,
  manualTradeDefaults,
  resolveManualAccount,
  screenshotFailedMessage,
  todayIso,
} from './manualTrade.js';

const gold = { id: 'g', name: 'Gold', pnl_denomination: 'usd' };
const cent = { id: 'c', name: 'Cent', pnl_denomination: 'cent' };

describe('copy', () => {
  it('keeps the classic wording', () => {
    expect(MANUAL_RESULT_OPTIONS.map((o) => o.label)).toEqual(['Win', 'Loss', 'BE']);
    expect(MANUAL_TRADE_COPY.noAccount).toBe('Create a trading account in Settings first.');
    expect(MANUAL_TRADE_COPY.saveFailed).toBe('Could not save manual trade.');
    expect(screenshotFailedMessage('Image must be under 5MB')).toBe(
      "Your trade was saved, but a screenshot could not be uploaded (Image must be under 5MB). You can add it from the trade's detail.",
    );
  });
});

describe('todayIso', () => {
  it('formats the local date', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('manualTradeDefaults', () => {
  const now = new Date(2026, 10, 25, 9);

  it('prefers the active account, then the first one', () => {
    expect(manualTradeDefaults({ activeAccount: cent, tradingAccounts: [gold, cent], now })).toEqual({
      date: '2026-11-25', result: 'win', rValue: '', pnl: '', session: '', notes: '', accountId: 'c',
    });
    expect(manualTradeDefaults({ activeAccount: null, tradingAccounts: [gold], now }).accountId).toBe('g');
    expect(manualTradeDefaults({ now }).accountId).toBe('');
  });
});

describe('accounts', () => {
  it('resolves the picked account, else the active one', () => {
    expect(resolveManualAccount([gold, cent], 'c', gold)).toBe(cent);
    expect(resolveManualAccount([gold], 'missing', gold)).toBe(gold);
    expect(resolveManualAccount([], '', null)).toBeNull();
  });

  it('maps accounts to select options', () => {
    expect(accountOptions([gold, cent])).toEqual([{ value: 'g', label: 'Gold' }, { value: 'c', label: 'Cent' }]);
  });
});

describe('manualPnlField', () => {
  it('follows the currency', () => {
    expect(manualPnlField('usd')).toEqual({ label: 'PnL (USD)', placeholder: '0.00' });
    expect(manualPnlField('cent')).toEqual({ label: 'PnL (¢)', placeholder: 'e.g. 1250' });
    expect(manualPnlField(undefined)).toEqual({ label: 'PnL (USD)', placeholder: '0.00' });
  });
});

describe('buildManualTrade', () => {
  it('fills blanks and tags the account', () => {
    expect(buildManualTrade(
      { date: '2026-11-25', result: 'loss', rValue: '', pnl: '', notes: '  ', session: '' },
      gold,
    )).toEqual({
      date: '2026-11-25',
      result: 'loss',
      r_value: 0,
      pnl_usd: 0,
      notes: null,
      session: null,
      source: 'manual',
      account: 'Gold',
      account_id: 'g',
    });
  });

  it('keeps entered values', () => {
    expect(buildManualTrade(
      { date: '2026-11-25', result: 'win', rValue: '1.5', pnl: '1250', notes: ' breakout ', session: 'ny' },
      cent,
    )).toMatchObject({ r_value: 1.5, pnl_usd: 1250, notes: 'breakout', session: 'ny', account_id: 'c' });
  });
});

describe('addPendingScreenshots', () => {
  const file = (name, ok = true) => ({ name, ok });
  let n = 0;
  const deps = {
    max: 3,
    validate: (f) => {
      if (!f.ok) throw new Error(`Bad ${f.name}`);
    },
    createId: () => `id${(n += 1)}`,
    createPreview: (f) => `blob:${f.name}`,
  };

  it('adds valid files with the Entry label', () => {
    n = 0;
    const out = addPendingScreenshots([], [file('a'), file('b')], deps);
    expect(out.error).toBeNull();
    expect(out.pending).toEqual([
      { id: 'id1', file: file('a'), label: 'Entry', preview: 'blob:a' },
      { id: 'id2', file: file('b'), label: 'Entry', preview: 'blob:b' },
    ]);
  });

  it('skips invalid files and reports the last error', () => {
    const out = addPendingScreenshots([], [file('x', false), file('a'), file('y', false)], deps);
    expect(out.pending.map((p) => p.preview)).toEqual(['blob:a']);
    expect(out.error).toBe('Bad y');
  });

  it('stops at the limit', () => {
    const existing = [{ id: 'p1' }, { id: 'p2' }];
    const out = addPendingScreenshots(existing, [file('a'), file('b')], deps);
    expect(out.pending).toHaveLength(3);
    expect(out.pending[2].preview).toBe('blob:a');
  });
});
