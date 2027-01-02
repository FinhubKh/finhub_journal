import { describe, expect, it } from 'vitest';
import { accountBroker, brokerListLabel, needsServerLookup, portfolioBrokers } from './overviewBrokers.js';

describe('overview brokers', () => {
  it('resolves a saved broker with its logo', () => {
    const b = accountBroker({ broker: 'exness' });
    expect(b.name).toBe('Exness');
    expect(b.logo).toContain('exness');
    expect(needsServerLookup({ broker: 'Exness' })).toBe(false);
  });

  it('falls back to the server when no broker is saved', () => {
    expect(needsServerLookup({ broker: '' })).toBe(true);
    expect(accountBroker({ broker: '' }, 'Exness-MT5Real8').name).toBe('Exness');
  });

  it('keeps unlisted brokers without a logo and hides placeholders', () => {
    expect(accountBroker({ broker: 'Zzz Broker' })).toMatchObject({ name: 'Zzz Broker', logo: '' });
    expect(accountBroker({ broker: 'Other / not listed' })).toBeNull();
    expect(accountBroker({ broker: 'Other / not listed' }, 'Zzz-Live').name).toBe('Zzz-Live');
  });

  it('lists each portfolio broker once', () => {
    const list = portfolioBrokers([{ id: 1, broker: 'Exness' }, { id: 2 }, { id: 3 }], { 2: 'Exness-MT5Real8' });
    expect(list.map((b) => b.name)).toEqual(['Exness']);
    expect(brokerListLabel(['A', 'B', 'C', 'D'].map((name) => ({ name })))).toBe('A, B, C +1 more');
  });
});
