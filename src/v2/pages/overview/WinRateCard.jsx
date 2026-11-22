import GlassCard from '../../ui/GlassCard';

const ARC = 'M10 60 A50 50 0 0 1 110 60';

export default function WinRateCard({ wins = 0, losses = 0 }) {
  const total = wins + losses;
  const rate = total > 0 ? Math.round((wins / total) * 100) : 0;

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
      <p className="ov-dial__note">Closed trades only</p>
    </GlassCard>
  );
}
