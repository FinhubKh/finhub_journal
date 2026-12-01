import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LuUpload } from 'react-icons/lu';
import { useBacktestCalendar } from '../../../hooks/useBacktestCalendar';
import { useBacktestDetail } from '../../../hooks/useBacktestDetail';
import { useMt5Upload } from '../../../hooks/useMt5Upload';
import { tradesForDay } from '../../../lib/backtestView';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import FileButton from '../../ui/FileButton';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import AutoBacktestBanner from './AutoBacktestBanner';
import BacktestCalendar from './BacktestCalendar';
import BacktestOverview from './BacktestOverview';
import DayTradesModal from './DayTradesModal';
import DetailHeader from './DetailHeader';
import Heatmap from './Heatmap';
import ReportSteps from './ReportSteps';
import UploadPreview from './UploadPreview';
import './backtests.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'heatmap', label: 'Heatmap' },
  { id: 'calendar', label: 'Calendar' },
];
const ACCEPT = '.html,.htm,text/html';

export default function BacktestDetailPage() {
  const { backtestId } = useParams();
  const navigate = useNavigate();
  const bt = useBacktestDetail(backtestId);
  const upload = useMt5Upload(backtestId, bt.reload);
  const [tab, setTab] = useState('overview');
  const [day, setDay] = useState(null);

  const openDay = useCallback((date, row) => setDay({ date, pnl: Number(row?.pnl) || 0 }), []);
  const cal = useBacktestCalendar({
    daily: bt.calendarDaily,
    loading: bt.loading,
    denomination: bt.currency,
    onOpenDay: openDay,
  });
  const trades = bt.meta?.trades;
  const dayTrades = useMemo(() => (day ? tradesForDay(trades, day.date) : []), [day, trades]);
  const backToList = () => navigate(`${V2_DASHBOARD}/strategy-lab`);

  if (bt.notFound) {
    return (
      <GlassCard className="bt-empty">
        <h2 className="bt-empty__title">Strategy not found</h2>
        <p className="v2-dim">It may have been deleted.</p>
        <Button variant="primary" onClick={backToList}>Back to strategies</Button>
      </GlassCard>
    );
  }

  let body = null;
  if (bt.loading) {
    body = (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading strategy…</span>
        <Skeleton height={420} />
      </div>
    );
  } else if (upload.preview) {
    body = <UploadPreview upload={upload} />;
  } else if (!bt.hasUpload) {
    body = bt.error ? null : (
      <>
        <GlassCard className="bt-empty bt-empty--steps">
          <span className="bt-empty__icon"><LuUpload aria-hidden="true" /></span>
          <h3 className="bt-empty__title">Upload this strategy’s tester report</h3>
          <p className="v2-dim">The overview, heatmap and calendar are built from your MT5 Strategy Tester report.</p>
          <ReportSteps />
          <FileButton variant="primary" accept={ACCEPT} onChange={upload.onFile} disabled={upload.parsing}>
            <LuUpload aria-hidden="true" />
            {upload.parsing ? 'Reading report…' : 'Upload .html report'}
          </FileButton>
        </GlassCard>
        <AutoBacktestBanner />
      </>
    );
  } else {
    body = (
      <>
        <div className="bt-tabs">
          <Seg label="Backtest views" options={TABS} value={tab} onChange={setTab} />
        </div>
        {tab === 'overview' ? <BacktestOverview meta={bt.meta} daily={bt.calendarDaily} currency={bt.currency} /> : null}
        {tab === 'heatmap' ? <Heatmap daily={bt.calendarDaily} denomination={bt.currency} /> : null}
        {tab === 'calendar' ? <BacktestCalendar cal={cal} /> : null}
      </>
    );
  }

  return (
    <>
      <DetailHeader bt={bt} upload={upload} accept={ACCEPT} onBack={backToList} />
      {bt.error ? <p className="v2-glass bt-alert" role="alert">{bt.error}</p> : null}
      {upload.parseError ? <p className="v2-glass bt-alert" role="alert">{upload.parseError}</p> : null}
      {body}
      <DayTradesModal
        open={Boolean(day)}
        date={day?.date}
        pnl={day?.pnl}
        trades={dayTrades}
        denomination={bt.currency}
        onClose={() => setDay(null)}
      />
    </>
  );
}
