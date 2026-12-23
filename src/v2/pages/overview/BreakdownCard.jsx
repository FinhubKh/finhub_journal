import { useMemo, useState } from 'react';
import { capitalize, fmtPnlStrict } from '../../../lib/format';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import { BREAKDOWN_KINDS, breakdownRows } from './breakdownRows';

export default function BreakdownCard({ breakdown, denomination }) {
  const [kind, setKind] = useState('symbol');
  const rows = useMemo(() => breakdownRows(breakdown?.[kind]), [breakdown, kind]);

  return (
    <GlassCard title="Breakdown">
      <Seg label="Group trades by" options={BREAKDOWN_KINDS} value={kind} onChange={setKind} />
      {rows.length === 0 ? (
        <p className="v2-empty">No breakdown data yet.</p>
      ) : (
        <ul className="ov-bd">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="ov-bd__top">
                <span className="ov-bd__name">{capitalize(r.name)}</span>
                <span className="ov-bd__meta num">
                  {kind === 'outcome' ? `${r.count} trades` : `${r.wr}% WR · ${r.count}t`}
                </span>
                <span className="ov-bd__pnl num" data-tone={r.pnl >= 0 ? 'good' : 'bad'}>
                  {fmtPnlStrict(r.pnl, denomination, { group: true })}
                </span>
              </div>
              <span className="ov-bd__bar" aria-hidden="true">
                <span data-tone={r.pnl >= 0 ? 'good' : 'bad'} style={{ width: `${Math.round(r.share * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
