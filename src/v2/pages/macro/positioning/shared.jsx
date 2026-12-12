import { MARKETS, POSITIONING_GROUPS } from '../../../../lib/positioning/markets';
import { REGIME_TEXT } from '../../../../lib/positioning/analysis';
import { Button } from '../../../ui/Button';
import GlassCard from '../../../ui/GlassCard';
import Select from '../../../ui/Select';
import Skeleton from '../../../ui/Skeleton';

export function MarketSelect({ value, onChange, markets = MARKETS }) {
  return (
    <Select
      aria-label="Market"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={POSITIONING_GROUPS.flatMap((g) =>
        markets.filter((m) => m.group === g).map((m) => ({ value: m.id, label: `${m.label} · ${g}` })),
      )}
    />
  );
}

/** Loading, error and empty states shared by the three tabs. */
export function DataState({ loading, error, retry, children }) {
  if (loading) {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading</span>
        <Skeleton height={220} />
      </div>
    );
  }
  if (error) {
    return (
      <GlassCard title="Could not load the data" role="alert">
        <p className="v2-dim">{error}</p>
        <Button className="mc-retry" onClick={retry}>Retry</Button>
      </GlassCard>
    );
  }
  return children;
}

/** Long/short split bar. Long is the accent colour; short is grey (green and red are for P&L only). */
export function SplitBar({ longPct, label }) {
  const pct = Math.max(0, Math.min(100, longPct ?? 0));
  return (
    <div className="pos-split" role="img" aria-label={label}>
      <span className="pos-split__long" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Where today's value sits within its own history: five zones, a marker. */
export function Gauge({ percentile, regime, label }) {
  const known = Number.isFinite(percentile);
  return (
    <div className="pos-gauge">
      <div className="pos-gauge__bar" role="img" aria-label={known ? `${label}: ${REGIME_TEXT[regime]}, ${Math.round(percentile)}th percentile` : `${label}: not enough history`}>
        {known ? <span className="pos-gauge__mark" style={{ left: `${Math.max(1, Math.min(99, percentile))}%` }} /> : null}
      </div>
      <div className="pos-gauge__ends" aria-hidden="true"><span>Least bullish</span><span>Most bullish</span></div>
    </div>
  );
}

/** Net-position line, oldest to newest, with a zero line. */
export function NetChart({ points, label }) {
  const vals = points.map((p) => p.net).filter((v) => Number.isFinite(v));
  if (vals.length < 2) return null;
  const W = 600;
  const H = 120;
  const lo = Math.min(...vals, 0);
  const hi = Math.max(...vals, 0);
  const span = hi - lo || 1;
  const x = (i) => (i / (points.length - 1)) * W;
  const y = (v) => H - ((v - lo) / span) * H;
  const path = points
    .map((p, i) => (Number.isFinite(p.net) ? `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.net).toFixed(1)}` : ''))
    .join(' ');
  return (
    <svg className="pos-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <line className="pos-chart__zero" x1="0" x2={W} y1={y(0)} y2={y(0)} />
      <path className="pos-chart__line" d={path} />
    </svg>
  );
}
