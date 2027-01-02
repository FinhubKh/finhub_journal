import { useEffect, useState } from 'react';
import { listInvestorCredentialsStatus } from '../../../api/investorSync';
import { needsServerLookup } from './overviewBrokers';

/** Sync servers by account id. Loaded only when a saved broker is missing. */
export default function useBrokerServers(accounts) {
  const [servers, setServers] = useState({});
  const missing = (accounts || []).filter(needsServerLookup).map((a) => a.id).join(',');

  useEffect(() => {
    if (!missing) return undefined;
    let alive = true;
    listInvestorCredentialsStatus()
      .then((rows) => {
        if (alive && Array.isArray(rows)) {
          setServers(Object.fromEntries(rows.map((r) => [r.trading_account_id, r.broker_server || ''])));
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [missing]);

  return servers;
}
