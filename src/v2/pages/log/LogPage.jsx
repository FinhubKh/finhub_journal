import { useMemo } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeModal } from '../../../context/TradeModalContext';
import { useTradeLog } from '../../../hooks/useTradeLog';
import { platformShort } from '../../../lib/accounts';
import { logSubtitle, pagerText, tradeRowView } from '../../../lib/tradeLogView';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import LogFilters from './LogFilters';
import LogTable from './LogTable';
import './log.css';

export default function LogPage() {
  const log = useTradeLog();
  const { viewMode, activeAccount, journalStats, resolveTradeAccount } = useAppData();
  const { open } = useTradeModal();
  const avgLoss = journalStats?.avgLoss;

  const items = useMemo(
    () => log.rows.map((trade) => ({ trade, view: tradeRowView(trade, { avgLoss, resolveTradeAccount }) })),
    [log.rows, avgLoss, resolveTradeAccount],
  );

  const subtitle = logSubtitle({
    isPortfolio: viewMode === 'portfolio',
    accountName: activeAccount?.name,
    balance: journalStats?.balance,
    denomination: activeAccount?.pnl_denomination,
    total: log.total,
    noun: log.noun,
    filtered: log.hasFilters && !log.isCashFilter,
    unfilteredTotal: log.unfilteredTotal,
  });

  const empty = log.total === 0 && items.length === 0;
  let body;
  if (empty && log.listLoading) {
    body = <div className="lg-state">Loading trades…</div>;
  } else if (empty) {
    body = (
      <div className="lg-state">
        {log.hasFilters || log.unfilteredTotal > 0
          ? `No ${log.noun}s match your filters.`
          : `No trades yet. Log a manual trade or sync from ${platformShort(activeAccount?.platform)}.`}
      </div>
    );
  } else {
    body = <LogTable items={items} onOpen={(trade) => open(trade, log.rows)} onDelete={log.removeTrade} />;
  }

  return (
    <section className="v2-glass lg-card" aria-busy={log.listLoading}>
      <header className="lg-toolbar">
        <LogFilters log={log} />
        <div className="lg-toolbar__meta">
          {log.unannotatedCount > 0 ? (
            <Badge tone="warn">{log.unannotatedCount} need review</Badge>
          ) : null}
          <p className="lg-toolbar__sub">{subtitle}</p>
        </div>
      </header>

      {body}

      {log.total > 0 ? (
        <footer className="lg-foot">
          <span>
            {pagerText({
              total: log.total,
              pageStart: log.pageStart,
              pageEnd: log.pageEnd,
              pageSize: log.pageSize,
              noun: log.noun,
            })}
          </span>
          {log.total > log.pageSize ? (
            <div className="lg-pager">
              <Button onClick={() => log.goToPage(log.page - 1)} disabled={log.page <= 1}>Previous</Button>
              <span className="lg-pager__label">Page {log.page} / {log.totalPages}</span>
              <Button onClick={() => log.goToPage(log.page + 1)} disabled={log.page >= log.totalPages}>Next</Button>
            </div>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}
