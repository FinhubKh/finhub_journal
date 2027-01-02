import { useMemo, useState } from 'react';
import { LuChevronRight } from 'react-icons/lu';
import { accountTypeLabel } from '../../../lib/accounts';
import { fmtPnlStrict } from '../../../lib/format';
import BrokerLogo from '../../shared/BrokerLogo';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import { COMPARE_SORTS, compareRows } from './accountCompare';
import { accountBroker } from './overviewBrokers';

const money = (v, d = 'usd') => fmtPnlStrict(v, d, { group: true });
const tone = (v) => (v > 0 ? 'good' : v < 0 ? 'bad' : undefined);

/** Portfolio view: every account with trades side by side. A row opens that account. */
export default function AccountCompareCard({ journalAccounts, tradingAccounts, servers = {}, onSelectAccount }) {
  const [sort, setSort] = useState('usd');
  const rows = useMemo(() => compareRows(journalAccounts, tradingAccounts, sort), [journalAccounts, tradingAccounts, sort]);
  if (rows.length < 2) return null;

  return (
    <GlassCard
      className="ov-cmp"
      title="Account comparison"
      actions={<Seg label="Sort accounts by" options={COMPARE_SORTS} value={sort} onChange={setSort} />}
    >
      <div className="ov-cmp__body">
        <div className="ov-cmp__grid ov-cmp__cols" aria-hidden="true">
          <span>Account</span>
          <span className="ov-cmp__bar" />
          <span>Trades</span>
          <span>Win rate</span>
          <span>Avg trade</span>
          <span>Net PnL</span>
          <span />
        </div>
        <ul className="ov-cmp__list">
          {rows.map((r) => {
            const broker = accountBroker(r.account, servers[r.account.id]);
            const sub = [broker?.name, accountTypeLabel(r.account.account_type)].filter(Boolean).join(' · ');
            return (
              <li key={r.account.id}>
                <button type="button" className="ov-cmp__grid ov-cmp__row" onClick={() => onSelectAccount(r.account.id)}>
                  <span className="ov-cmp__acct">
                    <span className="ov-cmp__logo" aria-hidden="true">
                      {broker?.logo
                        ? <BrokerLogo key={broker.logo} broker={broker.name} server={broker.server} size={28} />
                        : String(r.account.name || '?').charAt(0).toUpperCase()}
                    </span>
                    <span className="ov-acct__main">
                      <span className="ov-acct__label">{r.account.name}</span>
                      {sub ? <span className="ov-acct__sub">{sub}</span> : null}
                    </span>
                  </span>
                  <span className="ov-bd__bar ov-cmp__bar" aria-hidden="true">
                    <span data-tone={tone(r.usd)} style={{ width: `${Math.round(r.share * 100)}%` }} />
                  </span>
                  <span className="ov-cmp__cell num" data-label="Trades">{r.tradeCount}</span>
                  <span className="ov-cmp__cell num" data-label="Win rate" title={`${r.wins} wins, ${r.losses} losses`}>{r.wr}%</span>
                  <span className="ov-cmp__cell num" data-label="Avg trade" data-tone={tone(r.avg)}>{money(r.avg)}</span>
                  <span className="ov-cmp__pnl num" data-tone={tone(r.usd)}>
                    {money(r.usd)}
                    {r.denomination === 'cent' ? <small>{money(r.pnl, 'cent')}</small> : null}
                  </span>
                  <LuChevronRight className="ov-cmp__go" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </GlassCard>
  );
}
