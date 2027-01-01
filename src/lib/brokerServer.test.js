import { describe, expect, it } from 'vitest';
import { CUSTOM_SERVER_VALUE, brokerSelectOptions, serverSelectOptions } from '../data/mt5Brokers.js';
import {
  brokerFields,
  filterBrokerOptions,
  pickBroker,
  pickBrokerFields,
  serverFieldState,
  serverForPlatform,
  withCurrentBroker,
  withPlatform,
} from './brokerServer.js';

const EMPTY = { brokerId: '', serverChoice: '', customServer: '' };
const ALL = brokerSelectOptions({ includePlaceholder: true });
const firstServer = (id, platform) => serverSelectOptions(id, platform).find((o) => o.value !== CUSTOM_SERVER_VALUE).value;

describe('brokerFields', () => {
  it('derives the server and the display name', () => {
    expect(brokerFields(EMPTY, { brokerId: 'exness', serverChoice: 'Exness-MT5Real3' })).toEqual({
      brokerId: 'exness', serverChoice: 'Exness-MT5Real3', customServer: '', brokerServer: 'Exness-MT5Real3', brokerName: 'Exness',
    });
    expect(brokerFields(EMPTY, { brokerId: 'other', serverChoice: CUSTOM_SERVER_VALUE, customServer: ' My-Live ' })).toMatchObject({
      brokerServer: 'My-Live', brokerName: 'Other / not listed',
    });
    expect(brokerFields(EMPTY, { serverChoice: CUSTOM_SERVER_VALUE, customServer: 'Raw-1' }).brokerName).toBe('Raw-1');
  });

  it('keeps only broker keys', () => {
    expect(pickBrokerFields({ brokerId: 'a', serverChoice: 'b', customServer: 'c', brokerServer: 'd', brokerName: 'e', login: 'x' })).toEqual({
      brokerId: 'a', serverChoice: 'b', customServer: 'c', brokerServer: 'd', brokerName: 'e',
    });
  });
});

describe('filterBrokerOptions', () => {
  it('lists everything with the placeholder when there is no query', () => {
    expect(filterBrokerOptions(ALL, '', '')).toEqual(ALL);
  });

  it('matches name or id and keeps the selected broker', () => {
    const list = filterBrokerOptions(ALL, 'exn', 'blackwell');
    expect(list[0].value).toBe('blackwell');
    expect(list.some((o) => o.value === 'exness')).toBe(true);
    expect(list.some((o) => o.value === '')).toBe(false);
  });

  it('falls back to every broker when nothing matches', () => {
    const list = filterBrokerOptions(ALL, 'zzzz-nothing', '');
    expect(list).toEqual(ALL.filter((o) => o.value !== ''));
  });
});

describe('withCurrentBroker', () => {
  it('adds the placeholder or the chosen broker when the filter dropped it', () => {
    const exness = ALL.filter((o) => o.value === 'exness');
    expect(withCurrentBroker(exness, ALL, '')[0]).toEqual(ALL[0]);
    expect(withCurrentBroker(exness, ALL, 'exness')).toBe(exness);
    expect(withCurrentBroker(exness, ALL, 'blackwell').map((o) => o.value)).toEqual(['blackwell', 'exness']);
  });
});

describe('pickBroker', () => {
  it('picks the first server for the platform', () => {
    expect(pickBroker(EMPTY, 'exness', 'mt4')).toMatchObject({
      brokerId: 'exness', serverChoice: firstServer('exness', 'mt4'), customServer: '',
    });
  });

  it('falls back to a typed server for an unlisted broker and keeps the text', () => {
    expect(pickBroker({ ...EMPTY, customServer: 'Mine' }, 'other', 'mt5')).toMatchObject({
      brokerId: 'other', serverChoice: CUSTOM_SERVER_VALUE, customServer: 'Mine', brokerServer: 'Mine',
    });
  });

  it('clears everything for the placeholder', () => {
    expect(pickBroker({ brokerId: 'exness', serverChoice: 'x', customServer: 'y' }, '', 'mt5')).toEqual({
      brokerId: '', serverChoice: '', customServer: '', brokerServer: '', brokerName: '',
    });
  });

  it('refuses a coming soon broker and keeps the current selection', () => {
    const current = pickBroker(EMPTY, 'exness', 'mt5');
    expect(pickBroker(current, 'xm', 'mt5')).toEqual(current);
  });
});

describe('serverForPlatform', () => {
  it('keeps a server that the new platform lists', () => {
    const mt5 = firstServer('exness', 'mt5');
    expect(serverForPlatform({ brokerId: 'exness', serverChoice: mt5, customServer: '' }, 'mt5')).toBeNull();
  });

  it('switches to the first server of the new platform', () => {
    const mt5 = firstServer('exness', 'mt5');
    expect(serverForPlatform({ brokerId: 'exness', serverChoice: mt5, customServer: '' }, 'mt4')).toMatchObject({
      serverChoice: firstServer('exness', 'mt4'), brokerServer: firstServer('exness', 'mt4'),
    });
  });

  it('replaces a typed server on a platform switch, as classic did', () => {
    expect(serverForPlatform({ brokerId: 'exness', serverChoice: CUSTOM_SERVER_VALUE, customServer: 'Typed' }, 'mt4')).toMatchObject({
      serverChoice: firstServer('exness', 'mt4'), customServer: '',
    });
  });

  it('falls back to a typed server when the platform lists none', () => {
    const noMt4 = ALL.map((o) => o.value).find((id) => id && id !== 'other'
      && serverSelectOptions(id, 'mt4').every((o) => o.value === CUSTOM_SERVER_VALUE)
      && serverSelectOptions(id, 'mt5').some((o) => o.value !== CUSTOM_SERVER_VALUE));
    expect(noMt4).toBeTruthy();
    const current = { brokerId: noMt4, serverChoice: firstServer(noMt4, 'mt5'), customServer: '' };
    expect(serverForPlatform(current, 'mt4')).toMatchObject({ serverChoice: CUSTOM_SERVER_VALUE, brokerServer: '' });
    expect(serverForPlatform({ ...current, serverChoice: CUSTOM_SERVER_VALUE }, 'mt4')).toBeNull();
  });

  it('leaves unlisted brokers alone', () => {
    expect(serverForPlatform(EMPTY, 'mt4')).toBeNull();
    expect(serverForPlatform({ brokerId: 'other', serverChoice: CUSTOM_SERVER_VALUE, customServer: 'x' }, 'mt4')).toBeNull();
  });

  it('applies to a whole form', () => {
    const mt5 = firstServer('exness', 'mt5');
    const form = { name: 'A', platform: 'mt5', brokerId: 'exness', serverChoice: mt5, customServer: '', brokerServer: mt5, brokerName: 'Exness' };
    expect(withPlatform(form, 'mt4')).toMatchObject({ name: 'A', platform: 'mt4', serverChoice: firstServer('exness', 'mt4') });
    expect(withPlatform({ name: 'B', platform: 'mt4', ...EMPTY }, 'mt5')).toEqual({ name: 'B', platform: 'mt5', ...EMPTY });
  });
});

describe('serverFieldState', () => {
  it('shows the server list for a listed broker', () => {
    const s = serverFieldState({ brokerId: 'exness', serverChoice: firstServer('exness', 'mt5'), platform: 'mt5', mode: 'server' });
    expect(s).toMatchObject({ showBroker: false, showServerSelect: true, showCustom: false, serverAriaLabel: 'MT5 server', customLabel: 'Exact server name' });
    expect(s.serverHint).toBe('Use the exact server from your broker portal / MT5 login. Wrong server = login fails even with the right password.');
  });

  it('asks for a typed server without a broker, or when one is chosen', () => {
    expect(serverFieldState({ brokerId: '', serverChoice: '', platform: 'mt4' })).toMatchObject({
      showBroker: true, showServerSelect: false, showCustom: true, customLabel: 'MT4 server name',
      customPlaceholder: 'e.g. BlackwellGlobal2-Live3 or Exness-Real', serverValue: CUSTOM_SERVER_VALUE,
    });
    expect(serverFieldState({ brokerId: 'exness', serverChoice: CUSTOM_SERVER_VALUE, platform: 'mt5', mode: 'all' })).toMatchObject({
      showServerSelect: true, showCustom: true, customPlaceholder: 'e.g. STMarket-Live or Exness-MT5Real36',
    });
  });

  it('hides server fields on the broker step', () => {
    expect(serverFieldState({ brokerId: '', serverChoice: '', platform: 'mt5', mode: 'broker' })).toMatchObject({
      showBroker: true, showServerSelect: false, showCustom: false,
    });
  });

  it('includes ATFX Cambodia and global MT5/MT4 live and demo servers without duplicates', () => {
    const mt5 = serverSelectOptions('atfx', 'mt5').filter((o) => o.value !== CUSTOM_SERVER_VALUE);
    const mt4 = serverSelectOptions('atfx', 'mt4').filter((o) => o.value !== CUSTOM_SERVER_VALUE);
    expect(mt5[0].value).toBe('ATFXKH-LIVE2');
    expect(mt5.some((o) => o.value === 'ATFXGM18-Live')).toBe(true);
    expect(mt5.some((o) => o.value === 'ATFXGM-DEMO' && o.label.includes('(demo)'))).toBe(true);
    expect(new Set(mt5.map((o) => o.value)).size).toBe(mt5.length);
    expect(mt4.some((o) => o.value === 'ATFXGM1-Live')).toBe(true);
    expect(mt4.some((o) => o.value === 'ATFXGM15-DEMO' && o.label.includes('(demo)'))).toBe(true);
    expect(new Set(mt4.map((o) => o.value)).size).toBe(mt4.length);
  });
});
