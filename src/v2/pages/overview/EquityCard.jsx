import { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { LuMaximize2 } from 'react-icons/lu';
import { normalizePnlDenomination } from '../../../lib/accounts';
import { buildSeries, pointsFromProps } from '../../../lib/equityChart';
import { fmtBalance, fmtPnlStrict, moneySymbol } from '../../../lib/format';
import { equityChartConfig } from '../../lib/chartTheme';
import useChartTokens from '../../lib/useChartTokens';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Modal from '../../ui/Modal';

/** balance: values are account balances, so no "+" sign (PnL mode keeps it). */
function EquityCanvas({ series, tokens, denom, balance = false }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const sym = moneySymbol(denom);
    const formatValue = (v) => {
      const n = Number(v);
      const digits = Math.abs(n).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      if (balance) return n >= 0 ? `${sym}${digits}` : `-${sym}${digits}`;
      return n >= 0 ? `+${sym}${digits}` : `-${sym}${digits}`;
    };
    const chart = new Chart(canvasRef.current, equityChartConfig({
      labels: series.labels,
      values: series.dataUsd,
      peaks: series.peakUsd,
      tokens,
      formatValue,
    }));
    return () => chart.destroy();
  }, [series, tokens, denom, balance]);

  return <canvas ref={canvasRef} />;
}

/**
 * initialDeposit: where the curve starts. 0 (the Overview) plots cumulative trade PnL;
 * a backtest passes its starting balance so the curve is the account balance.
 */
export default function EquityCard({ daily, denomination, initialDeposit = 0 }) {
  const denom = normalizePnlDenomination(denomination);
  const tokens = useChartTokens();
  const [expanded, setExpanded] = useState(false);
  const series = useMemo(
    () => buildSeries(pointsFromProps(daily), denom, initialDeposit),
    [daily, denom, initialDeposit],
  );
  const empty = series.labels.length === 0;
  const last = empty ? null : series.dataUsd[series.dataUsd.length - 1];
  const lastText = initialDeposit > 0
    ? fmtBalance(last, denom, { group: true })
    : fmtPnlStrict(last, denom, { group: true });

  const actions = empty ? null : (
    <>
      <span className="ov-total" data-tone={last >= initialDeposit ? 'good' : 'bad'}>{lastText}</span>
      <IconButton label="Expand chart" onClick={() => setExpanded(true)}>
        <LuMaximize2 aria-hidden="true" />
      </IconButton>
    </>
  );

  return (
    <>
      <GlassCard className="ov-equity" title="Equity curve" actions={actions}>
        {empty ? (
          <p className="v2-empty">No trades to chart yet.</p>
        ) : (
          <div className="ov-equity__canvas">
            <EquityCanvas series={series} tokens={tokens} denom={denom} balance={initialDeposit > 0} />
          </div>
        )}
      </GlassCard>
      <Modal open={expanded} onClose={() => setExpanded(false)} title="Equity curve" size="xl">
        <div className="ov-equity__canvas ov-equity__canvas--modal">
          <EquityCanvas series={series} tokens={tokens} denom={denom} balance={initialDeposit > 0} />
        </div>
      </Modal>
    </>
  );
}
