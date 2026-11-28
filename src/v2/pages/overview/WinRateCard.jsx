import GlassCard from '../../ui/GlassCard';

const ARC = 'M10 60 A50 50 0 0 1 110 60';

/** `rate` is the same whole-number win rate the KPI row shows (stats.wr); wins/losses only label the dial. */
export default function WinRateCard({ rate = 0, wins = 0, losses = 0 }) {
  return (
    <GlassCard title="Win rate" actions={<span className="v2-dim num">{wins}W · {losses}L</span>}>
      <div className="ov-dial" role="img" aria-label={`Win rate ${rate}%`}>
        <svg viewBox="0 0 120 66" aria-hidden="true">
          <path className="ov-dial__track" d={ARC} pathLength="100" />
          {rate > 0 ? (
            <path className="ov-dial__value" d={ARC} pathLength="100" style={{ strokeDasharray: `${rate} 100` }} />
          ) : null}
        </svg>
        <span className="ov-dial__label num">{rate}%</span>
      </div>
      <p className="ov-dial__note">Of closed trades</p>
    </GlassCard>
  );
}
