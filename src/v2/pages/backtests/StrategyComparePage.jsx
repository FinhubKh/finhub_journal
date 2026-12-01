import { useNavigate } from 'react-router-dom';
import { LuArrowLeft, LuChartLine } from 'react-icons/lu';
import { useBacktests } from '../../../hooks/useBacktests';
import { useStrategyEquityCompare } from '../../../hooks/useStrategyEquityCompare';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import StrategyCompareChart from './StrategyCompareChart';
import './backtests.css';

/** Dedicated section for overlaying equity curves across Strategy Lab results. */
export default function StrategyComparePage() {
  const navigate = useNavigate();
  const list = useBacktests();
  const compare = useStrategyEquityCompare(list.ranked);
  const back = () => navigate(`${V2_DASHBOARD}/strategy-lab`);

  let body;
  if (list.loading) {
    body = (
      <div aria-busy="true" aria-live="polite" className="bt-compare-page__fill">
        <span className="sr-only">Loading strategies…</span>
        <Skeleton height={420} />
      </div>
    );
  } else if (list.error) {
    body = (
      <div className="v2-glass bt-alert" role="alert">
        <span>{list.error}</span>
        <Button onClick={list.reload}>Retry</Button>
      </div>
    );
  } else if (list.rows.length === 0 || compare.uploadedCount === 0) {
    body = (
      <GlassCard className="bt-empty">
        <span className="bt-empty__icon"><LuChartLine aria-hidden="true" /></span>
        <h3 className="bt-empty__title">No curves to compare yet</h3>
        <p className="v2-dim">
          Upload MT5 Strategy Tester reports on at least two strategies, then come back here to overlay their equity.
        </p>
        <Button variant="primary" onClick={back}>Back to Strategy Lab</Button>
      </GlassCard>
    );
  } else {
    body = (
      <StrategyCompareChart
        labels={compare.labels}
        series={compare.series}
        loading={compare.loading}
        error={compare.error}
        uploadedCount={compare.uploadedCount}
      />
    );
  }

  return (
    <div className="bt-page bt-compare-page">
      <div className="bt-compare-page__nav">
        <Button onClick={back}>
          <LuArrowLeft aria-hidden="true" />
          Back
        </Button>
      </div>

      <header className="bt-compare-page__head">
        <h2 className="bt-compare-page__title">
          <LuChartLine aria-hidden="true" className="bt-head__spark" />
          Equity comparison
        </h2>
        <p className="bt-compare-page__sub">
          Cumulative PnL (USD) for every strategy that has a tester report, aligned by date.
        </p>
      </header>

      <div className="bt-compare-page__body">
        {body}
      </div>
    </div>
  );
}
