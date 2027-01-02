import { useEffect, useMemo, useState } from 'react';
import { listInvestorCredentialsStatus } from '../../../api/investorSync';
import { accountBroker, needsServerLookup, portfolioBrokers } from './overviewBrokers';

/** Brokers for the accounts in view. Loads sync servers only when a saved broker is missing. */
export default function useOverviewBrokers(accounts, activeAccount) {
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

  return useMemo(() => {
    if (!activeAccount) return portfolioBrokers(accounts, servers);
    const one = accountBroker(activeAccount, servers[activeAccount.id]);
    return one ? [one] : [];
  }, [accounts, activeAccount, servers]);
}
