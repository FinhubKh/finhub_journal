import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useBacktestCalendar } from '../../../hooks/useBacktestCalendar';
import { useSharedBacktest } from '../../../hooks/useSharedBacktest';
import { V2_BASE } from '../../../lib/basePath';
import { tradesForDay } from '../../../lib/backtestView';
import { fmtDateShort } from '../../../lib/format';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import BacktestCalendar from '../backtests/BacktestCalendar';
import BacktestOverview from '../backtests/BacktestOverview';
import DayTradesModal from '../backtests/DayTradesModal';
import Heatmap from '../backtests/Heatmap';
import '../backtests/backtests.css';
import './share.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'calendar', label: 'Calendar' },
];

/** A shared strategy: the owner's v2 backtest views, read-only (no upload, publish or share). */
export default function SharedBacktestPage() {
  const { token } = useParams();
  const shared = useSharedBacktest(token);
  const [tab, setTab] = useState('overview');
  const [day, setDay] = useState(null);
  const openDay = useCallback((date, row) => setDay({ date, pnl: Number(row?.pnl) || 0 }), []);
  const cal = useBacktestCalendar({
    daily: shared.calendarDaily,
    loading: shared.loading,
    denomination: shared.currency,
    onOpenDay: openDay,
  });
  const trades = shared.meta?.trades;
  const dayTrades = useMemo(() => (day ? tradesForDay(trades, day.date) : []), [day, trades]);

  if (shared.loading) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading strategy…</span>
        <Skeleton height={420} />
      </div>
    );
  }

  if (shared.error || !shared.meta) {
    return (
      <GlassCard className="sh-unavailable">
        <h1 className="v2-card__title">Link unavailable</h1>
        <p className="v2-dim">{shared.error || 'Strategy not found or no longer public.'}</p>
        <Link className="v2-btn v2-btn--ghost" to={V2_BASE}>Go to FinhubKH</Link>
      </GlassCard>
    );
  }

  const m = shared.meta;
  // Classic showed `report_symbol || symbol`; backtestMeta only reads report_symbol.
  const symbol = m.symbol || shared.row?.symbol;
  const range = m.rangeFrom && m.rangeTo ? `${fmtDateShort(m.rangeFrom)} → ${fmtDateShort(m.rangeTo)}` : 'Read-only backtest';

  return (
    <>
      <header className="sh-head">
        <div>
          <p className="sh-eyebrow">Shared strategy</p>
          <h1 className="sh-title">{m.name}</h1>
          <p className="sh-sub">{symbol ? `${symbol} · ` : ''}{range}</p>
        </div>
        <div className="sh-head__actions">
          <Seg label="Strategy views" options={TABS} value={tab} onChange={setTab} />
          <Link className="v2-btn v2-btn--ghost" to={V2_BASE}>Create your own</Link>
        </div>
      </header>

      {tab === 'overview' ? <BacktestOverview meta={m} daily={shared.calendarDaily} currency={shared.currency} /> : null}
      {tab === 'heatmap' ? <Heatmap daily={shared.calendarDaily} denomination={shared.currency} /> : null}
      {tab === 'calendar' ? <BacktestCalendar cal={cal} /> : null}

      <DayTradesModal
        open={Boolean(day)}
        date={day?.date}
        pnl={day?.pnl}
        trades={dayTrades}
        denomination={shared.currency}
        onClose={() => setDay(null)}
      />
    </>
  );
}
