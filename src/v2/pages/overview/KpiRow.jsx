import { fmtBalance, fmtPnlStrict } from '../../../lib/format';
import { formatProfitFactor } from '../../../lib/overviewMetrics';
import { portfolioRiskHint } from '../../../lib/overviewHealth';
import Kpi from '../../ui/Kpi';

const signTone = (n) => (n >= 0 ? 'good' : 'bad');

/** `m` is the result of computeOverviewMetrics. */
export default function KpiRow({ m, denomination, portfolioScope = false }) {
  const pfText = formatProfitFactor(m.pf);
  const maxDdHint = m.maxDdPercent > 0 ? `${m.maxDdPercent}% of capital` : 'Peak-to-trough';
  return (
    <div className={portfolioScope ? 'ov-kpis ov-kpis--portfolio' : 'ov-kpis'}>
      <Kpi
        label="Current balance"
        value={fmtBalance(m.currentBalance, denomination, { group: true })}
        hint={m.withdrawals > 0
          ? `In ${fmtBalance(m.deposits, denomination, { group: true })} · out ${fmtBalance(m.withdrawals, denomination, { group: true })}`
          : `Deposited ${fmtBalance(m.deposits || m.capitalBase, denomination, { group: true })}`}
      />
      <Kpi
        label="Trade PnL"
        value={fmtPnlStrict(m.totalPnl, denomination, { group: true })}
        hint={`${m.wins}W · ${m.losses}L closed`}
        tone={signTone(m.totalPnl)}
      />
      <Kpi
        label="Max drawdown"
        value={m.maxDd > 0 ? fmtBalance(m.maxDd, denomination, { group: true }) : '—'}
        hint={portfolioRiskHint(maxDdHint, portfolioScope)}
        tone={m.maxDd > 0 ? 'bad' : 'neutral'}
      />
      <Kpi
        label="Expectancy"
        value={m.trades > 0 ? fmtPnlStrict(m.expectancy, denomination, { group: true }) : '—'}
        hint={m.avgR ? `Per trade · avg ${m.avgR > 0 ? '+' : ''}${m.avgR.toFixed(2)}R` : 'Average per trade'}
        tone={m.trades > 0 ? signTone(m.expectancy) : 'neutral'}
      />
      <Kpi
        label="Profit factor"
        value={pfText}
        hint="Gross wins ÷ gross losses"
        tone={pfText === '—' ? 'neutral' : m.pfPositive ? 'good' : 'bad'}
      />
      <Kpi label="Trades" value={m.trades ? m.trades.toLocaleString('en-US') : '—'} hint={`${m.tradingDays} trading day${m.tradingDays === 1 ? '' : 's'}`} />
    </div>
  );
}
