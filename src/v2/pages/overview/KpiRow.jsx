import { fmtBalance, fmtPnlStrict } from '../../../lib/format';
import { formatProfitFactor } from '../../../lib/overviewMetrics';
import Kpi from '../../ui/Kpi';

const signTone = (n) => (n >= 0 ? 'good' : 'bad');

/** `m` is the result of computeOverviewMetrics. */
export default function KpiRow({ m, denomination }) {
  const pfText = formatProfitFactor(m.pf);
  return (
    <>
      <div className="ov-kpis">
        <Kpi
          label="Current balance"
          value={fmtBalance(m.currentBalance, denomination)}
          hint={m.withdrawals > 0
            ? `In ${fmtBalance(m.deposits, denomination)} · out ${fmtBalance(m.withdrawals, denomination)}`
            : `Deposited ${fmtBalance(m.deposits || m.capitalBase, denomination)}`}
        />
        <Kpi
          label="Trade PnL"
          value={fmtPnlStrict(m.totalPnl, denomination)}
          hint={`${m.wins}W · ${m.losses}L closed`}
          tone={signTone(m.totalPnl)}
        />
        <Kpi
          label="Max drawdown"
          value={m.maxDd > 0 ? fmtBalance(m.maxDd, denomination) : '—'}
          hint={m.maxDdPercent > 0 ? `${m.maxDdPercent}% of capital` : 'Peak-to-trough on closed trades'}
        />
        <Kpi
          label="Expectancy"
          value={m.trades > 0 ? fmtPnlStrict(m.expectancy, denomination) : '—'}
          hint={m.avgR ? `Per trade · avg ${m.avgR > 0 ? '+' : ''}${m.avgR.toFixed(2)}R` : 'Average result per trade'}
          tone={m.trades > 0 ? signTone(m.expectancy) : 'neutral'}
        />
      </div>
      <div className="ov-chips">
        <Kpi
          size="sm"
          label="Profit factor"
          value={pfText}
          hint="Gross wins ÷ gross losses"
          tone={pfText === '—' ? 'neutral' : m.pfPositive ? 'good' : 'bad'}
        />
        <Kpi
          size="sm"
          label="Win rate"
          value={m.trades > 0 ? `${m.wr}%` : '—'}
          hint={m.trades > 0 ? `${m.trades} closed` : 'No closed trades'}
        />
        <Kpi size="sm" label="Trades" value={m.trades || '—'} hint={`${m.tradingDays} trading days`} />
      </div>
    </>
  );
}
