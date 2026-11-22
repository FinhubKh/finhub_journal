import { fmtPnlStrict } from '../../../lib/format';
import GlassCard from '../../ui/GlassCard';
import StatGrid from '../../ui/StatGrid';

/** Profit factor and expectancy live in the KPI rows, so they are not repeated here. */
export default function RiskCard({ m, denomination }) {
  let maxDdValue = '—';
  if (m.maxDdPercent > 0) maxDdValue = `${m.maxDdPercent}%`;
  else if (m.maxDd > 0) maxDdValue = fmtPnlStrict(-m.maxDd, denomination);

  return (
    <GlassCard title="Risk">
      <StatGrid
        items={[
          {
            label: 'Max drawdown',
            value: maxDdValue,
            hint: m.maxDdPercent > 0 && m.maxDd > 0 ? fmtPnlStrict(-m.maxDd, denomination) : undefined,
            tone: m.maxDd > 0 ? 'bad' : 'neutral',
          },
          { label: 'Sharpe ratio', value: m.sharpe != null ? m.sharpe.toFixed(2) : '—', hint: 'Annualised, daily' },
          { label: 'Recovery factor', value: m.recovery > 0 ? m.recovery.toFixed(2) : '—', hint: 'Net PnL ÷ max drawdown' },
          { label: 'Break-evens', value: String(m.beCount), hint: 'Trades at zero' },
        ]}
      />
    </GlassCard>
  );
}
