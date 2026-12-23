import { useMemo } from 'react';
import { fmtPnlStrict } from '../../../lib/format';
import { computeHighlights } from '../../../lib/highlights';
import GlassCard from '../../ui/GlassCard';
import StatGrid from '../../ui/StatGrid';

export default function HighlightsCard({ m, daily, sessions, denomination }) {
  const h = useMemo(() => computeHighlights({ daily, sessions }), [daily, sessions]);

  return (
    <GlassCard title="Highlights">
      <StatGrid
        items={[
          {
            label: 'Best trade',
            value: m.bestTrade > 0 ? fmtPnlStrict(m.bestTrade, denomination, { group: true }) : '—',
            tone: m.bestTrade > 0 ? 'good' : 'neutral',
          },
          {
            label: 'Worst trade',
            value: m.worstTrade < 0 ? fmtPnlStrict(m.worstTrade, denomination, { group: true }) : '—',
            tone: m.worstTrade < 0 ? 'bad' : 'neutral',
          },
          { label: 'Win streak', value: m.bestStreak > 0 ? String(m.bestStreak) : '—', hint: 'Consecutive wins' },
          { label: 'Loss streak', value: m.worstStreak > 0 ? String(m.worstStreak) : '—', hint: 'Consecutive losses' },
          { label: 'Best day', value: h.bestDay },
          { label: 'Best session', value: h.bestSession },
          { label: 'Best year', value: h.bestYear },
          { label: 'Best month', value: h.bestMonth },
        ]}
      />
    </GlassCard>
  );
}
