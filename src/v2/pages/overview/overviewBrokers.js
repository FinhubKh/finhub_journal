import { OTHER_BROKER_ID, brokerDisplayName, getMt5Broker } from '../../../data/mt5Brokers.js';
import { brokerFieldsForExisting } from '../../../lib/brokerServer.js';

const PLACEHOLDERS = new Set(['other', brokerDisplayName(OTHER_BROKER_ID).toLowerCase()]);

function savedBroker(account) {
  const name = String(account?.broker || '').trim();
  return PLACEHOLDERS.has(name.toLowerCase()) ? '' : name;
}

/** True when the saved broker alone can't identify a known broker. */
export function needsServerLookup(account) {
  const name = savedBroker(account);
  return !name || !brokerFieldsForExisting('', name).brokerId;
}

/** Broker name and logo for an account, or null when unknown. `logo` is '' for unlisted brokers. */
export function accountBroker(account, server = '') {
  const saved = savedBroker(account);
  const cleanServer = String(server || account?.metaapi_server || '').trim();
  const { brokerId } = brokerFieldsForExisting(cleanServer, saved);
  const known = brokerId && brokerId !== OTHER_BROKER_ID ? getMt5Broker(brokerId) : null;
  if (known) return { name: known.name, logo: known.logo || '', server: cleanServer };
  const name = saved || cleanServer;
  return name ? { name, logo: '', server: cleanServer } : null;
}

/** Each broker once, in account order. */
export function portfolioBrokers(accounts, servers = {}) {
  const seen = new Map();
  for (const account of accounts || []) {
    const broker = accountBroker(account, servers[account.id]);
    const key = broker?.name.toLowerCase();
    if (key && !seen.has(key)) seen.set(key, broker);
  }
  return [...seen.values()];
}

export function brokerListLabel(brokers, max = 3) {
  const names = brokers.slice(0, max).map((b) => b.name).join(', ');
  return brokers.length > max ? `${names} +${brokers.length - max} more` : names;
}
