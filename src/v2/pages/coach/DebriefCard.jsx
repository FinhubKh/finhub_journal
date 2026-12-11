import { useEffect, useRef, useState } from 'react';
import { getTradesByIds, markDebriefSeen } from '../../../api/coach';
import { useTradeModal } from '../../../context/TradeModalContext';
import { COACH_SEEN_EVENT, debriefView, followedLabel, gradeTone, periodLabel } from '../../../lib/coachView';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';

function TradeChips({ ids }) {
  const { open } = useTradeModal();
  const [trades, setTrades] = useState([]);
  const key = (ids || []).join(',');
  useEffect(() => {
    let alive = true;
    getTradesByIds(key ? key.split(',') : []).then((rows) => alive && setTrades(rows)).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  if (!trades.length) return null;
  return (
    <div className="co-chips" aria-label="Trades the coach refers to">
      {trades.map((t) => (
        <button key={t.id} type="button" className="co-chip" onClick={() => open(t)}>
          {t.symbol || 'Trade'} · {t.date}
        </button>
      ))}
    </div>
  );
}

function List({ title, items }) {
  if (!items?.length) return null;
  return (
    <div className="co-sec">
      <p className="co-sec__title">{title}</p>
      <ul className="co-list">{items.map((s, i) => <li key={`${i}:${s}`}>{s}</li>)}</ul>
    </div>
  );
}

export default function DebriefCard({ debrief, onAsk, onRetry }) {
  const view = debriefView(debrief);
  const ref = useRef(null);
  const c = debrief.content || {};

  // Mark seen once half the card has been on screen.
  useEffect(() => {
    const el = ref.current;
    if (view !== 'ready' || debrief.seen_at || !el) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      markDebriefSeen(debrief.id)
        .then(() => window.dispatchEvent(new Event(COACH_SEEN_EVENT)))
        .catch(() => {});
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [view, debrief.id, debrief.seen_at]);

  const followed = followedLabel(c.followed_last_focus);
  return (
    <GlassCard
      as="article"
      ref={ref}
      className="co-card"
      title={periodLabel(debrief)}
      actions={debrief.grade ? <Badge tone={gradeTone(debrief.grade)}>Grade {debrief.grade}</Badge> : null}
    >
      {view === 'working' ? (
        <div className="co-working" role="status">
          <Skeleton height={14} />
          <p>Coach is reviewing your {debrief.kind === 'weekly' ? 'week' : 'day'}…</p>
        </div>
      ) : null}

      {view === 'failed' ? (
        <div className="co-failed" role="alert">
          {debrief.error === 'no_trades' ? (
            <p>The trades for this period were removed, so there is nothing to review.</p>
          ) : (
            <>
              <p>Couldn't write this one.</p>
              <Button onClick={() => onRetry(debrief)}>Retry</Button>
            </>
          )}
        </div>
      ) : null}

      {view === 'ready' ? (
        <div className="co-body">
          {!debrief.seen_at ? <span className="co-new">New</span> : null}
          <p className="co-headline">{c.headline}</p>
          <p className="co-expl">{c.explanation}</p>
          <List title="Went well" items={c.went_well} />
          <div className="co-sec co-sec--mistake">
            <p className="co-sec__title">Main mistake</p>
            <p>{c.main_mistake}</p>
          </div>
          <List title="Patterns this week" items={c.patterns} />
          {c.week_vs_baseline ? <p className="co-expl">{c.week_vs_baseline}</p> : null}
          {followed ? <p className="co-followed">Last focus: {followed}</p> : null}
          <div className="co-focus">
            <p className="co-sec__title">Focus {debrief.kind === 'weekly' ? 'next week' : 'next session'}</p>
            <p>{c.focus_next}</p>
          </div>
          <TradeChips ids={c.trade_ids} />
          {debrief.status === 'stale' || debrief.status === 'running' ? (
            <p className="co-note">Updating with newly synced trades…</p>
          ) : null}
          <div className="co-card__foot">
            <Button onClick={() => onAsk(debrief)}>Ask about this</Button>
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}
