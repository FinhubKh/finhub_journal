import { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { LuMaximize2 } from 'react-icons/lu';
import { normalizePnlDenomination } from '../../../lib/accounts';
import { buildSeries, pointsFromProps } from '../../../lib/equityChart';
import { fmtPnlStrict, moneySymbol } from '../../../lib/format';
import { equityChartConfig } from '../../lib/chartTheme';
import useChartTokens from '../../lib/useChartTokens';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Modal from '../../ui/Modal';

function EquityCanvas({ series, tokens, denom }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const sym = moneySymbol(denom);
    const formatValue = (v) => {
      const n = Number(v);
      return n >= 0 ? `+${sym}${n.toFixed(2)}` : `-${sym}${Math.abs(n).toFixed(2)}`;
    };
    const chart = new Chart(canvasRef.current, equityChartConfig({
      labels: series.labels,
      values: series.dataUsd,
      peaks: series.peakUsd,
      tokens,
      formatValue,
    }));
    return () => chart.destroy();
  }, [series, tokens, denom]);

  return <canvas ref={canvasRef} />;
}

export default function EquityCard({ daily, denomination }) {
  const denom = normalizePnlDenomination(denomination);
  const tokens = useChartTokens();
  const [expanded, setExpanded] = useState(false);
  // The curve starts at 0 so it shows cumulative trade PnL (same as classic).
  const series = useMemo(() => buildSeries(pointsFromProps(daily), denom, 0), [daily, denom]);
  const empty = series.labels.length === 0;
  const last = empty ? null : series.dataUsd[series.dataUsd.length - 1];

  const actions = empty ? null : (
    <>
      <span className="ov-total" data-tone={last >= 0 ? 'good' : 'bad'}>{fmtPnlStrict(last, denom)}</span>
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
            <EquityCanvas series={series} tokens={tokens} denom={denom} />
          </div>
        )}
      </GlassCard>
      <Modal open={expanded} onClose={() => setExpanded(false)} title="Equity curve" size="xl">
        <div className="ov-equity__canvas ov-equity__canvas--modal">
          <EquityCanvas series={series} tokens={tokens} denom={denom} />
        </div>
      </Modal>
    </>
  );
}
