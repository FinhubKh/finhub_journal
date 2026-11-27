/**
 * Broker → server picking for investor connect (wizard and investor panel).
 * The emitted `brokerServer` is the exact MetaTrader server string the bridge needs.
 */
import {
  CUSTOM_SERVER_VALUE,
  OTHER_BROKER_ID,
  brokerDisplayName,
  resolveMt5Server,
  serverSelectOptions,
} from '../data/mt5Brokers.js';
import { platformShort } from './accounts.js';

export const BROKER_SEARCH_PLACEHOLDER = 'Search brokers (Blackwell, ST Markets, ATFX…)';

/** The five broker fields with `patch` applied; brokerServer and brokerName are derived. */
export function brokerFields(current, patch = {}) {
  const merged = {
    brokerId: current.brokerId,
    serverChoice: current.serverChoice,
    customServer: current.customServer,
    ...patch,
  };
  const brokerServer = resolveMt5Server(merged.brokerId, merged.serverChoice, merged.customServer);
  return { ...merged, brokerServer, brokerName: brokerDisplayName(merged.brokerId) || brokerServer };
}

/** Only the broker keys of a form (what a fields component emits). */
export function pickBrokerFields(next) {
  return {
    brokerId: next.brokerId,
    serverChoice: next.serverChoice,
    customServer: next.customServer,
    brokerServer: next.brokerServer,
    brokerName: next.brokerName,
  };
}

/** Broker options for the search text. The selected broker stays listed; no match lists all. */
export function filterBrokerOptions(all, query, brokerId) {
  const q = String(query || '').trim().toLowerCase();
  const base = all.filter((o) => o.value !== '' || !q);
  if (!q) return base;
  const matched = base.filter((o) => o.value && (o.label.toLowerCase().includes(q) || o.value.includes(q)));
  const selected = all.find((o) => o.value === brokerId);
  if (selected && selected.value && !matched.some((o) => o.value === selected.value)) matched.unshift(selected);
  return matched.length ? matched : base;
}

/**
 * For a native <select>: make sure the current value is one of the options (the placeholder
 * while no broker is chosen), else the browser shows the first option as if it were chosen.
 */
export function withCurrentBroker(options, all, brokerId) {
  const value = brokerId || '';
  if (options.some((o) => o.value === value)) return options;
  const current = all.find((o) => o.value === value);
  return current ? [current, ...options] : options;
}

/** Choosing a broker: its first server (or a typed one when it lists none). */
export function pickBroker(current, nextId, platform) {
  if (!nextId) return brokerFields(current, { brokerId: '', serverChoice: '', customServer: '' });
  const first = serverSelectOptions(nextId, platform).find((o) => o.value !== CUSTOM_SERVER_VALUE);
  const serverChoice = first?.value || CUSTOM_SERVER_VALUE;
  return brokerFields(current, {
    brokerId: nextId,
    serverChoice,
    customServer: serverChoice === CUSTOM_SERVER_VALUE ? current.customServer : '',
  });
}

/**
 * After an MT4 ↔ MT5 switch: the broker fields to use, or null to keep them. A server listed
 * for the new platform stays; otherwise the broker's first server for that platform is picked,
 * or, when it lists none, the form falls back to a typed server.
 */
export function serverForPlatform(current, platform) {
  const { brokerId, serverChoice } = current;
  if (!brokerId || brokerId === OTHER_BROKER_ID) return null;
  const values = serverSelectOptions(brokerId, platform)
    .map((o) => o.value)
    .filter((v) => v && v !== CUSTOM_SERVER_VALUE);
  if (!values.length) {
    return serverChoice && serverChoice !== CUSTOM_SERVER_VALUE
      ? brokerFields(current, { serverChoice: CUSTOM_SERVER_VALUE })
      : null;
  }
  if (serverChoice && serverChoice !== CUSTOM_SERVER_VALUE && values.includes(serverChoice)) return null;
  if (values[0] === serverChoice) return null;
  return brokerFields(current, { serverChoice: values[0], customServer: '' });
}

/** Form update for a platform change: the platform plus whatever serverForPlatform decides. */
export function withPlatform(form, platform) {
  return { ...form, platform, ...(serverForPlatform(form, platform) || {}) };
}

/** What the broker / server fields show. mode: 'all' | 'broker' | 'server'. */
export function serverFieldState({ brokerId, serverChoice, platform, mode = 'all' }) {
  const showServer = mode === 'all' || mode === 'server';
  const short = platformShort(platform);
  const serverOptions = serverSelectOptions(brokerId, platform);
  const listed = Boolean(brokerId) && brokerId !== OTHER_BROKER_ID;
  return {
    showBroker: mode === 'all' || mode === 'broker',
    showServerSelect: showServer && listed && serverOptions.some((o) => o.value !== CUSTOM_SERVER_VALUE),
    showCustom: showServer && (!listed || serverChoice === CUSTOM_SERVER_VALUE || serverOptions.length <= 1),
    serverOptions,
    serverValue: serverChoice || CUSTOM_SERVER_VALUE,
    serverAriaLabel: `${short} server`,
    serverHint: `Use the exact server from your broker portal / ${short} login. Wrong server = login fails even with the right password.`,
    customLabel: listed ? 'Exact server name' : `${short} server name`,
    customPlaceholder: short === 'MT4'
      ? 'e.g. BlackwellGlobal2-Live3 or Exness-Real'
      : 'e.g. STMarket-Live or Exness-MT5Real36',
  };
}
