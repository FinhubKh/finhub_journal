import { useEffect, useMemo, useState } from 'react';
import { fetchTradesPage } from '../../../api';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeModal } from '../../../context/TradeModalContext';
import { fmtPnlStrict } from '../../../lib/format';
import { storageGet, storageSet } from '../../../lib/storage';
import { countLabel, tradeRowView } from '../../../lib/tradeLogView';
import ShareCardTrigger from '../../shared/shareCard/ShareCardTrigger';
import { preferredAccountForTrades } from '../../shared/shareCard/shareCardText';
import Modal from '../../ui/Modal';
import Textarea from '../../ui/Textarea';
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

function dayNoteKey(accountId, date) {
  return `fh.calDayNote.${accountId || 'all'}.${date}`;
}

function readDayNote(accountId, date) {
  if (!date) return '';
  return storageGet('local', dayNoteKey(accountId, date)) || '';
}

/** Trade history plus a local day-review note for one calendar day. */
export default function CalendarDayModal({ open, date, pnl = 0, denomination, onClose }) {
  const { viewMode, activeAccount, tradingAccounts, journalStats, resolveTradeAccount } = useAppData();
  const { open: openTrade } = useTradeModal();
  const [trades, setTrades] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState('');

  const accountId = viewMode === 'portfolio' ? null : activeAccount?.id || null;
  const avgLoss = journalStats?.avgLoss;
  // One account selected: share that one. All accounts: open the card on the account that traded most
  // today (by account_id, the way the card counts), or the default account when none can be told.
  const shareAccountId = accountId || preferredAccountForTrades(trades, tradingAccounts);

  useEffect(() => {
    if (!open || !date) {
      setTrades([]);
      setError(null);
      setNote('');
      return undefined;
    }

    setNote(readDayNote(accountId, date));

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

  function handleNoteChange(event) {
    const next = event.target.value.slice(0, 2000);
    setNote(next);
    if (date) storageSet('local', dayNoteKey(accountId, date), next);
  }

  return (
    <Modal open={open} onClose={onClose} title="Day review" size="xl">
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

          <label className="cal-day-modal__note">
            <span>Day note</span>
            <Textarea
              rows={3}
              value={note}
              maxLength={2000}
              placeholder="What worked, what to skip tomorrow…"
              onChange={handleNoteChange}
            />
          </label>
        </div>
      ) : null}
    </Modal>
  );
}
