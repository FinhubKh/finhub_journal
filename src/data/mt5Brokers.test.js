import { describe, expect, it } from 'vitest';
import {
  OTHER_BROKER_ID,
  brokerSelectOptions,
  getMt5Broker,
  isBrokerComingSoon,
  listMt5BrokersSorted,
} from './mt5Brokers.js';

const LIVE_BROKERS = ['blackwell', 'stmarket', 'atfx', 'lirunex', 'exness'];
const COMING_SOON_BROKERS = [
  'alphagold',
  'bfx',
  'brokerjet',
  'xaumerlion',
  'tridentpro',
  'pplink',
  'yai',
  'xm',
  'icmarkets',
  'pepperstone',
  'fbs',
  'roboforex',
  'tickmill',
  'fxpro',
  'fusionmarkets',
  'litefinance',
  'alpari',
  'forextime',
];

describe('coming soon brokers', () => {
  it('keeps brokers that have already synced live', () => {
    for (const id of LIVE_BROKERS) {
      expect(isBrokerComingSoon(id)).toBe(false);
      expect(getMt5Broker(id)?.comingSoon).toBeFalsy();
    }
    expect(isBrokerComingSoon(OTHER_BROKER_ID)).toBe(false);
  });

  it('marks brokers with no successful live connection as coming soon', () => {
    for (const id of COMING_SOON_BROKERS) {
      expect(isBrokerComingSoon(id)).toBe(true);
      expect(getMt5Broker(id)?.comingSoon).toBe(true);
    }
  });

  it('still lists every catalog broker, including coming soon ones', () => {
    const ids = listMt5BrokersSorted().map((b) => b.id);
    for (const id of [...LIVE_BROKERS, ...COMING_SOON_BROKERS, OTHER_BROKER_ID]) {
      expect(ids).toContain(id);
    }
  });

  it('disables coming soon brokers in the connect picker and labels them', () => {
    const opts = brokerSelectOptions();
    const xm = opts.find((o) => o.value === 'xm');
    const exness = opts.find((o) => o.value === 'exness');
    expect(exness).toMatchObject({ disabled: false });
    expect(exness.label).not.toMatch(/coming soon/i);
    expect(xm).toMatchObject({ disabled: true });
    expect(xm.label).toMatch(/Coming soon/);
  });
});
