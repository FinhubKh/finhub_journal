import { useEffect, useMemo, useRef, useState } from 'react';
import { getTradesByIds, markDebriefSeen } from '../../../api/coach';
import { useTradeModal } from '../../../context/TradeModalContext';
import {
  canRetry, COACH_SEEN_EVENT, countsAsSeen, debriefMetrics, debriefView, followedLabel,
  formatDebriefCopyText, formatSignedUsd, gradeTone, orderByIds, periodLabel,
} from '../../../lib/coachView';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';

const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

function TradeChips({ ids }) {
  const { open } = useTradeModal();
  const [trades, setTrades] = useState([]);
  const key = (ids || []).join(',');
  useEffect(() => {
    let alive = true;
    const wanted = key ? key.split(',') : [];
    getTradesByIds(wanted).then((rows) => alive && setTrades(orderByIds(rows, wanted))).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  if (!trades.length) return null;
  return (
    <div className="co-chips" role="group" aria-label="Trades the AI Advisor refers to">
      {trades.map((t) => (
        <button key={t.id} type="button" className="co-chip" onClick={() => open(t)}>
          {t.symbol || 'Trade'} · {t.date}
        </button>
      ))}
    </div>
  );
}

/**
 * The card's own failure note is plain text, not an alert: a feed of old cards must not announce each failure
 * when it loads. `retryError` (why the trader's Retry did not work) is an alert: they just asked for it.
 */
function FailedNote({ debrief, onRetry, retryError }) {
  if (debrief.error === 'no_trades') {
    return <p className="co-failed">The trades for this period were removed, so there is nothing to review.</p>;
  }
  if (!canRetry(debrief)) return <p className="co-failed">AI Advisor couldn't write this one.</p>;
  return (
    <div className="co-failed-wrap">
      <div className="co-failed">
        <p>Couldn't write this one.</p>
        <Button onClick={() => onRetry(debrief)}>Retry</Button>
      </div>
      {retryError ? <p className="co-error" role="alert">{retryError}</p> : null}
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

function MetricsStrip({ metrics }) {
  if (!metrics?.hasOverview) return null;
  const pnlTone = metrics.netPnl > 0 ? 'good' : metrics.netPnl < 0 ? 'bad' : 'neutral';
  const pfLabel = metrics.profitFactor == null
    ? (metrics.netPnl > 0 ? '∞' : '—')
    : metrics.profitFactor.toFixed(2);
  return (
    <dl className="co-kpis" aria-label="Period performance metrics">
      <div className="co-kpi">
        <dt>Net PnL</dt>
        <dd data-tone={pnlTone}>{formatSignedUsd(metrics.netPnl)}</dd>
      </div>
      <div className="co-kpi">
        <dt>Trades</dt>
        <dd>{metrics.trades} <span>({metrics.wins}W/{metrics.losses}L)</span></dd>
      </div>
      <div className="co-kpi">
        <dt>Win Rate</dt>
        <dd>{metrics.winRate.toFixed(1)}%</dd>
      </div>
      <div className="co-kpi">
        <dt>Profit Factor</dt>
        <dd>{pfLabel}</dd>
      </div>
      <div className="co-kpi">
        <dt>Worst Loss</dt>
        <dd data-tone={metrics.worstLoss != null ? 'bad' : 'neutral'}>
          {metrics.worstLoss != null ? formatSignedUsd(metrics.worstLoss) : '—'}
        </dd>
      </div>
    </dl>
  );
}

function LeakAlerts({ alerts }) {
  if (!alerts?.length) return null;
  return (
    <ul className="co-leaks" aria-label="Detected execution flags">
      {alerts.map((a) => (
        <li key={a.label} className="co-leak" data-tone={a.tone || 'warn'}>{a.label}</li>
      ))}
    </ul>
  );
}

function GradeBreakdown({ score, reasons }) {
  if (!reasons?.length) return null;
  return (
    <details className="co-grade-detail">
      <summary className="co-grade-summary">
        Score breakdown{score != null ? ` (${score}/4)` : ''}
      </summary>
      <ul className="co-grade-reasons">
        {reasons.map((reason, idx) => <li key={`${idx}:${reason}`}>{reason}</li>)}
      </ul>
    </details>
  );
}

export default function DebriefCard({ debrief, onAsk, onRetry, retryError = '' }) {
  const view = debriefView(debrief);
  const ref = useRef(null);
  const [copied, setCopied] = useState(false);
  const c = debrief.content || {};
  const metrics = useMemo(() => debriefMetrics(debrief), [debrief]);

  async function copyBrief() {
    try {
      await navigator.clipboard?.writeText(formatDebriefCopyText(debrief));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  }

  // Mark seen once half the card (or, for a tall card, half the screen) is showing.
  // Fine thresholds, so the callback also fires while a tall card scrolls past.
  useEffect(() => {
    const el = ref.current;
    if (view !== 'ready' || debrief.seen_at || !el) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some(countsAsSeen)) return;
      io.disconnect();
      markDebriefSeen(debrief.id)
        .then(() => window.dispatchEvent(new Event(COACH_SEEN_EVENT)))
        .catch(() => {});
    }, { threshold: THRESHOLDS });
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
          <p>AI Advisor is reviewing your {debrief.kind === 'weekly' ? 'week' : 'day'}…</p>
        </div>
      ) : null}

      {view === 'failed' ? <FailedNote debrief={debrief} onRetry={onRetry} retryError={retryError} /> : null}

      {view === 'ready' ? (
        <div className="co-body">
          {!debrief.seen_at ? <span className="co-new">New</span> : null}
          <MetricsStrip metrics={metrics} />
          <LeakAlerts alerts={metrics?.leaksAlerts} />
          <GradeBreakdown score={metrics?.gradeScore} reasons={metrics?.gradeReasons} />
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
            <Button onClick={copyBrief}>{copied ? 'Copied' : 'Copy brief'}</Button>
            <Button onClick={() => onAsk(debrief)}>Ask about this</Button>
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}
