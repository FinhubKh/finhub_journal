import { useMemo, useState } from 'react';
import { CUSTOM_SERVER_VALUE, brokerSelectOptions } from '../data/mt5Brokers';
import { brokerFields, filterBrokerOptions, pickBroker, serverFieldState } from '../lib/brokerServer';

/**
 * Broker search + broker / server pickers. Every change goes to `onChange` with all five broker
 * fields. A platform switch is the form's job (see withPlatform in lib/brokerServer), so these
 * fields can mount and unmount (wizard steps) without touching the chosen server.
 */
export function useBrokerServerFields({ brokerId = '', serverChoice = '', customServer = '', platform = 'mt5', mode = 'all', onChange }) {
  const [query, setQuery] = useState('');
  const all = useMemo(() => brokerSelectOptions({ includePlaceholder: true }), []);
  const filtered = useMemo(() => filterBrokerOptions(all, query, brokerId), [all, query, brokerId]);
  const state = useMemo(
    () => serverFieldState({ brokerId, serverChoice, platform, mode }),
    [brokerId, serverChoice, platform, mode],
  );
  const current = { brokerId, serverChoice, customServer };

  return {
    ...state,
    query,
    setQuery,
    allBrokers: all,
    brokers: filtered.length ? filtered : all,
    chooseBroker(nextId) {
      setQuery('');
      onChange(pickBroker(current, nextId, platform));
    },
    chooseServer(value) {
      onChange(brokerFields(current, { serverChoice: value }));
    },
    typeServer(text) {
      onChange(brokerFields(current, { serverChoice: CUSTOM_SERVER_VALUE, customServer: text }));
    },
  };
}
