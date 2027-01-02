import { fmtPnlStrict } from '../../../lib/format';
import { portfolioRiskHint } from '../../../lib/overviewHealth';
import GlassCard from '../../ui/GlassCard';
import StatGrid from '../../ui/StatGrid';

/**
 * Profit factor and expectancy live in the KPI rows, so they are not repeated here.
 * sharpeHint: where the Sharpe figure comes from (a backtest shows the ratio MT5 reports).
 */
export default function RiskCard({ m, denomination, sharpeHint = 'Annualised, daily', portfolioScope = false }) {
  let maxDdValue = '—';
  if (m.maxDdPercent > 0) maxDdValue = `${m.maxDdPercent}%`;
  else if (m.maxDd > 0) maxDdValue = fmtPnlStrict(-m.maxDd, denomination, { group: true });

  const moneyHint = m.maxDdPercent > 0 && m.maxDd > 0
    ? fmtPnlStrict(-m.maxDd, denomination, { group: true })
    : undefined;
  const maxDdHint = moneyHint
    ? portfolioRiskHint(moneyHint, portfolioScope)
    : (portfolioScope && m.maxDd > 0 ? 'Worst account' : undefined);

  return (
    <GlassCard title="Risk">
      <StatGrid
        items={[
          {
            label: 'Max drawdown',
            value: maxDdValue,
            hint: maxDdHint,
            tone: m.maxDd > 0 ? 'bad' : 'neutral',
          },
          { label: 'Sharpe ratio', value: m.sharpe != null ? m.sharpe.toFixed(2) : '—', hint: sharpeHint },
          { label: 'Recovery factor', value: m.recovery > 0 ? m.recovery.toFixed(2) : '—', hint: 'Net PnL ÷ max drawdown' },
          { label: 'Break-evens', value: String(m.beCount), hint: 'Trades at zero' },
        ]}
      />
    </GlassCard>
  );
}
