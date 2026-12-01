import { useMemo } from 'react';
import { computeBacktestMetrics } from '../../../lib/backtestView';
import { fmtBalance, fmtPnlStrict } from '../../../lib/format';
import Kpi from '../../ui/Kpi';
import BreakdownCard from '../overview/BreakdownCard';
import EquityCard from '../overview/EquityCard';
import HighlightsCard from '../overview/HighlightsCard';
import RiskCard from '../overview/RiskCard';
import WinRateCard from '../overview/WinRateCard';
import '../overview/overview.css';

const signTone = (n) => (n >= 0 ? 'good' : 'bad');

/** Same grid as the v2 Overview, fed from the backtest's report. */
export default function BacktestOverview({ meta, daily, currency }) {
  const m = useMemo(() => computeBacktestMetrics(meta, daily), [meta, daily]);
  return (
    <div className="bt-overview">
      <div className="ov-kpis ov-kpis--4">
        <Kpi
          label="Ending balance"
          value={fmtBalance(m.endingBalance, currency)}
          hint={`Started at ${fmtBalance(m.initialDeposit, currency)}`}
        />
        <Kpi
          label="Net PnL"
          value={fmtPnlStrict(m.totalPnl, currency)}
          hint={`${m.wins}W · ${m.losses}L`}
          tone={signTone(m.totalPnl)}
        />
        <Kpi
          label="Profit factor"
          value={m.pfText}
          hint="Gross wins ÷ gross losses"
          tone={m.pfText === '—' ? 'neutral' : m.pfPositive ? 'good' : 'bad'}
        />
        <Kpi label="Win rate" value={`${m.wr}%`} hint={`${m.trades} closed`} />
      </div>
      <div className="ov-chips">
        <Kpi
          size="sm"
          label="Expectancy"
          value={m.expectancy !== 0 ? fmtPnlStrict(m.expectancy, currency) : '—'}
          hint="Per trade"
          tone={m.expectancy !== 0 ? signTone(m.expectancy) : 'neutral'}
        />
        <Kpi size="sm" label="Trades" value={m.trades || '—'} hint={`${m.tradingDays} trading days`} />
        <Kpi size="sm" label="Currency" value={currency.toUpperCase()} hint={meta.symbol || 'Strategy tester'} />
      </div>
      <div className="ov-row">
        <EquityCard daily={daily} denomination={currency} initialDeposit={m.initialDeposit} />
        <WinRateCard rate={m.wr} wins={m.wins} losses={m.losses} />
      </div>
      <div className="ov-row ov-row--3">
        <RiskCard m={m} denomination={currency} sharpeHint="As reported by MT5" />
        <HighlightsCard m={m} daily={daily} sessions={meta.breakdown?.session} denomination={currency} />
        <BreakdownCard breakdown={meta.breakdown} denomination={currency} />
      </div>
    </div>
  );
}
