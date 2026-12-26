import { fmtPnlStrict } from '../../../lib/format';
import GlassCard from '../../ui/GlassCard';

const ARC = 'M10 60 A50 50 0 0 1 110 60';

/**
 * `rate` is the same whole-number win rate the KPI row shows (stats.wr);
 * wins/losses/be and optional avgWin/avgLoss give context without leaving empty card void.
 */
export default function WinRateCard({
  rate = 0,
  wins = 0,
  losses = 0,
  be = 0,
  avgWin = 0,
  avgLoss = 0,
  denomination = 'usd',
}) {
  const closed = wins + losses + be;
  const winPct = closed > 0 ? (wins / closed) * 100 : 0;
  const bePct = closed > 0 ? (be / closed) * 100 : 0;
  const lossPct = closed > 0 ? Math.max(0, 100 - winPct - bePct) : 0;
  const absAvgWin = Math.abs(Number(avgWin) || 0);
  const absAvgLoss = Math.abs(Number(avgLoss) || 0);
  const showEdge = absAvgWin > 0 || absAvgLoss > 0;
  const payoff = absAvgWin > 0 && absAvgLoss > 0 ? absAvgWin / absAvgLoss : null;

  return (
    <GlassCard className="ov-wr" title="Win rate" actions={<span className="v2-dim num">{wins}W · {losses}L</span>}>
      <div className="ov-wr__body">
        <div className="ov-dial" role="img" aria-label={`Win rate ${rate}%`}>
          <svg viewBox="0 0 120 66" aria-hidden="true">
            <path
              className={`ov-dial__track${losses > 0 ? ' ov-dial__track--loss' : ''}`}
              d={ARC}
              pathLength="100"
            />
            {rate > 0 ? (
              <path className="ov-dial__value" d={ARC} pathLength="100" style={{ strokeDasharray: `${rate} 100` }} />
            ) : null}
          </svg>
          <span className="ov-dial__label num">{rate}%</span>
        </div>
        <p className="ov-dial__note">
          {closed > 0 ? `Of ${closed.toLocaleString('en-US')} closed trade${closed === 1 ? '' : 's'}` : 'Of closed trades'}
        </p>

        {closed > 0 ? (
          <div className="ov-wr__split">
            <div className="ov-wr__bar" aria-hidden="true">
              {winPct > 0 ? <span className="ov-wr__seg ov-wr__seg--good" style={{ width: `${winPct}%` }} /> : null}
              {bePct > 0 ? <span className="ov-wr__seg ov-wr__seg--flat" style={{ width: `${bePct}%` }} /> : null}
              {lossPct > 0 ? <span className="ov-wr__seg ov-wr__seg--bad" style={{ width: `${lossPct}%` }} /> : null}
            </div>
            <div className="ov-wr__legend">
              <span><i className="ov-wr__dot ov-wr__dot--good" aria-hidden="true" />{wins} wins</span>
              {be > 0 ? <span><i className="ov-wr__dot ov-wr__dot--flat" aria-hidden="true" />{be} BE</span> : null}
              <span><i className="ov-wr__dot ov-wr__dot--bad" aria-hidden="true" />{losses} losses</span>
            </div>
          </div>
        ) : null}

        {showEdge ? (
          <dl className="ov-wr__edge">
            <div>
              <dt>Avg win</dt>
              <dd className="num" data-tone={absAvgWin > 0 ? 'good' : 'neutral'}>
                {absAvgWin > 0 ? fmtPnlStrict(absAvgWin, denomination, { group: true }) : '—'}
              </dd>
            </div>
            <div>
              <dt>Avg loss</dt>
              <dd className="num" data-tone={absAvgLoss > 0 ? 'bad' : 'neutral'}>
                {absAvgLoss > 0 ? fmtPnlStrict(-absAvgLoss, denomination, { group: true }) : '—'}
              </dd>
            </div>
            <div>
              <dt>Payoff</dt>
              <dd className="num" data-tone={payoff != null ? (payoff >= 1 ? 'good' : 'bad') : 'neutral'}>
                {payoff != null ? `${payoff.toFixed(2)}×` : '—'}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>
    </GlassCard>
  );
}
