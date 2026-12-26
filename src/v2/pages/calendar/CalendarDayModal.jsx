import { useEffect, useMemo, useState } from 'react';
import { fetchTradesPage } from '../../../api';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeModal } from '../../../context/TradeModalContext';
import { fmtPnlStrict } from '../../../lib/format';
import { countLabel, tradeRowView } from '../../../lib/tradeLogView';
import ShareCardTrigger from '../../shared/shareCard/ShareCardTrigger';
import { preferredAccountForTrades } from '../../shared/shareCard/shareCardText';
import Modal from '../../ui/Modal';
import LogTable from '../log/LogTable';
import '../log/log.css';

function dateLabel(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Trade history for one calendar day (account or portfolio scope). */
export default function CalendarDayModal({ open, date, pnl = 0, denomination, onClose }) {
  const { viewMode, activeAccount, tradingAccounts, journalStats, resolveTradeAccount } = useAppData();
  const { open: openTrade } = useTradeModal();
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const accountId = viewMode === 'portfolio' ? null : activeAccount?.id || null;
  const avgLoss = journalStats?.avgLoss;
  // One account selected: share that one. All accounts: open the card on the account that traded most
  // today (by account_id, the way the card counts), or the default account when none can be told.
  const shareAccountId = accountId || preferredAccountForTrades(trades, tradingAccounts);

  useEffect(() => {
    if (!open || !date) {
      setTrades([]);
      setError(null);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchTradesPage({
      accountId: accountId || undefined,
      from: date,
      to: date,
      page: 1,
      pageSize: 200,
    })
      .then(({ trades: rows }) => {
        if (!cancelled) setTrades(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setTrades([]);
          setError(err?.message || 'Could not load trades');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [open, date, accountId]);

  const items = useMemo(
    () => trades.map((trade) => ({
      trade,
      view: tradeRowView(trade, { avgLoss, resolveTradeAccount }),
    })),
    [trades, avgLoss, resolveTradeAccount],
  );

  return (
    <Modal open={open} onClose={onClose} title="Trade history" size="xl">
      {open ? (
        <div className="cal-day-modal">
          <div className="cal-day-modal__head">
            <p className="cal-day-modal__sum">
              {dateLabel(date)}
              {' · '}
              {loading ? 'Loading…' : countLabel(trades.length, 'trade')}
              {' · '}
              <span className="lg-tone" data-tone={pnl >= 0 ? 'good' : 'bad'}>
                {fmtPnlStrict(pnl, denomination)}
              </span>
            </p>
            {/* Real trades only: a day that has just a manual-PnL entry has no card to share. */}
            {!loading && trades.length > 0 ? (
              <ShareCardTrigger iconOnly label="Share this day" kind="day" date={date} accountId={shareAccountId} />
            ) : null}
          </div>

          {error ? (
            <p className="v2-empty" role="alert">{error}</p>
          ) : null}

          {!error && loading ? (
            <p className="v2-empty">Loading trades…</p>
          ) : null}

          {!error && !loading && items.length === 0 ? (
            <p className="v2-empty">No trades logged for this day.</p>
          ) : null}

          {!error && !loading && items.length > 0 ? (
            <div className="cal-day-modal__table">
              <LogTable items={items} onOpen={(t) => openTrade(t, trades)} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
