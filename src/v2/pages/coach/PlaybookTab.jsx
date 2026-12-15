import { useEffect, useId, useState } from 'react';
import { generatePlaybookMemo, getPlaybookAudit } from '../../../api/coach';
import { chatErrorMessage, formatSignedUsd } from '../../../lib/coachView';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';

const RANGES = [
  { id: 'month', label: 'This month' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: 'all', label: 'All time' },
];

const PROP_BADGE = {
  strong: { tone: 'good', label: 'Prop Ready' },
  caution: { tone: 'warn', label: 'Needs Tuning' },
  high_risk: { tone: 'bad', label: 'High Risk' },
};

function formatMemoCopy(audit, memo) {
  const lines = [
    `FinHubKH AI Advisor — Executive Playbook Audit (${audit?.range?.label || ''})`,
  ];
  if (audit?.overview) {
    const o = audit.overview;
    const pf = o.profit_factor == null ? '—' : o.profit_factor.toFixed(2);
    lines.push(`Overview: ${formatSignedUsd(o.net_pnl)} | ${o.trades} trades (${o.win_rate_pct.toFixed(1)}% WR) | PF ${pf} | Max DD -$${Math.abs(o.max_drawdown?.usd || 0).toFixed(2)}`);
  }
  if (memo?.headline) lines.push('', memo.headline);
  if (memo?.executive_summary) lines.push(memo.executive_summary);
  if (memo?.trade_more?.length) lines.push('', 'Scale up:', ...memo.trade_more.map((x) => `- ${x}`));
  if (memo?.stop_doing?.length) lines.push('', 'Cut immediately:', ...memo.stop_doing.map((x) => `- ${x}`));
  if (memo?.top_priority_rule) lines.push('', `Priority rule: ${memo.top_priority_rule}`);
  if (memo?.prop_verdict) lines.push(`Prop readiness: ${memo.prop_verdict}`);
  return lines.join('\n');
}

export default function PlaybookTab({ accountId, onAskPrompt }) {
  const [range, setRange] = useState('90d');
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [memo, setMemo] = useState(null);
  const [memoBusy, setMemoBusy] = useState(false);
  const [memoError, setMemoError] = useState('');
  const [copied, setCopied] = useState(false);
  const matrixCaptionId = useId();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setMemo(null);
    setMemoError('');
    getPlaybookAudit(accountId, range)
      .then((data) => alive && setAudit(data))
      .catch((e) => alive && setError(chatErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [accountId, range]);

  async function runExecutiveAudit() {
    setMemoBusy(true);
    setMemoError('');
    try {
      const res = await generatePlaybookMemo(accountId, range);
      if (res?.audit) setAudit(res.audit);
      setMemo(res?.memo || null);
    } catch (e) {
      setMemoError(chatErrorMessage(e));
    } finally {
      setMemoBusy(false);
    }
  }

  async function copyMemo() {
    try {
      await navigator.clipboard?.writeText(formatMemoCopy(audit, memo));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }

  const ov = audit?.overview;
  const hasTrades = Boolean(ov && ov.trades > 0);
  const prop = audit?.prop_readiness;
  const propBadge = PROP_BADGE[prop?.status] || PROP_BADGE.caution;

  return (
    <div className="co-playbook">
      <div className="co-playbook__bar">
        <Seg label="Audit window" options={RANGES} value={range} onChange={setRange} />
        <Button
          variant="primary"
          onClick={runExecutiveAudit}
          disabled={loading || memoBusy || !hasTrades}
        >
          {memoBusy ? 'Writing executive audit…' : (memo ? 'Refresh AI audit' : 'Write AI executive audit')}
        </Button>
      </div>

      {memoError ? <p className="co-error" role="alert">{memoError}</p> : null}

      {memoBusy && !memo ? (
        <GlassCard className="co-card" title="AI Executive Audit">
          <div className="co-working" role="status">
            <Skeleton height={16} />
            <p>AI Advisor is compiling your {audit?.range?.label?.toLowerCase() || range} playbook audit…</p>
          </div>
        </GlassCard>
      ) : null}

      {memo ? (
        <GlassCard
          className="co-card co-memo"
          title={`Executive Audit · ${audit?.range?.label || range}`}
          actions={<Button onClick={copyMemo}>{copied ? 'Copied' : 'Copy report'}</Button>}
        >
          <div className="co-body">
            {memo.headline ? <p className="co-headline">{memo.headline}</p> : null}
            <p className="co-expl">{memo.executive_summary}</p>
            <div className="co-playbook-split">
              {memo.trade_more?.length ? (
                <div className="co-sec">
                  <p className="co-sec__title">Scale up</p>
                  <ul className="co-list">{memo.trade_more.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
              ) : null}
              {memo.stop_doing?.length ? (
                <div className="co-sec co-sec--mistake">
                  <p className="co-sec__title">Cut immediately</p>
                  <ul className="co-list">{memo.stop_doing.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
              ) : null}
            </div>
            {memo.top_priority_rule ? (
              <div className="co-focus">
                <p className="co-sec__title">Top priority rule</p>
                <p>{memo.top_priority_rule}</p>
              </div>
            ) : null}
            {memo.prop_verdict ? <p className="co-followed">Prop readiness: {memo.prop_verdict}</p> : null}
          </div>
        </GlassCard>
      ) : null}

      {loading ? <Skeleton height={240} /> : null}

      {!loading && error ? (
        <GlassCard className="co-empty">
          <p className="co-error" role="alert">{error}</p>
        </GlassCard>
      ) : null}

      {!loading && !error && !hasTrades ? (
        <GlassCard className="co-empty">
          <p>No closed trades in this window yet. Pick a wider range or sync trades first.</p>
        </GlassCard>
      ) : null}

      {!loading && !error && hasTrades ? (
        <>
          <GlassCard className="co-card" title={`Performance Audit · ${audit.range.label}`}>
            <div className="co-body">
              <dl className="co-kpis co-kpis--wide" aria-label="Audit overview metrics">
                <div className="co-kpi">
                  <dt>Net PnL</dt>
                  <dd data-tone={ov.net_pnl > 0 ? 'good' : ov.net_pnl < 0 ? 'bad' : 'neutral'}>
                    {formatSignedUsd(ov.net_pnl)}
                  </dd>
                </div>
                <div className="co-kpi">
                  <dt>Trades</dt>
                  <dd>{ov.trades} <span>({ov.wins}W/{ov.losses}L)</span></dd>
                </div>
                <div className="co-kpi">
                  <dt>Win Rate</dt>
                  <dd>{ov.win_rate_pct.toFixed(1)}%</dd>
                </div>
                <div className="co-kpi">
                  <dt>Profit Factor</dt>
                  <dd>{ov.profit_factor == null ? (ov.net_pnl > 0 ? '∞' : '—') : ov.profit_factor.toFixed(2)}</dd>
                </div>
                <div className="co-kpi">
                  <dt>Expectancy</dt>
                  <dd data-tone={ov.expectancy > 0 ? 'good' : ov.expectancy < 0 ? 'bad' : 'neutral'}>
                    {formatSignedUsd(ov.expectancy)}
                  </dd>
                </div>
                <div className="co-kpi">
                  <dt>Max Drawdown</dt>
                  <dd data-tone={ov.max_drawdown?.usd > 0 ? 'bad' : 'neutral'}>
                    {ov.max_drawdown?.usd > 0 ? `-$${ov.max_drawdown.usd.toFixed(2)}` : '$0.00'}
                  </dd>
                </div>
              </dl>

              {audit.leaks?.alerts?.length ? (
                <ul className="co-leaks" aria-label="Detected execution leaks">
                  {audit.leaks.alerts.map((a) => (
                    <li key={a.label} className="co-leak" data-tone={a.tone || 'warn'}>{a.label}</li>
                  ))}
                </ul>
              ) : null}

              {audit.monthly?.length > 1 ? (
                <div className="co-sec">
                  <p className="co-sec__title">Monthly trajectory</p>
                  <div className="co-months">
                    {audit.monthly.map((m) => (
                      <div key={m.month} className="co-month">
                        <span className="co-month__label">{m.month}</span>
                        <strong data-tone={m.pnl > 0 ? 'good' : m.pnl < 0 ? 'bad' : 'neutral'}>
                          {formatSignedUsd(m.pnl)}
                        </strong>
                        <span className="co-month__meta">{m.trades}t · {m.win_rate.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </GlassCard>

          {audit.what_if?.length ? (
            <GlassCard className="co-card" title="What-If Simulator (Exact Trade Replay)">
              <div className="co-whatif-grid">
                {audit.what_if.map((s) => {
                  const improves = s.delta_pnl > 0;
                  return (
                    <article key={s.id} className="co-whatif">
                      <div className="co-whatif__top">
                        <p className="co-whatif__title">{s.title}</p>
                        <Badge tone={improves ? 'good' : 'neutral'}>
                          {formatSignedUsd(s.delta_pnl)}
                        </Badge>
                      </div>
                      <p className="co-whatif__sub">{s.subtitle}</p>
                      <p className="co-whatif__nums">
                        {formatSignedUsd(s.actual_pnl)} → <strong>{formatSignedUsd(s.simulated_pnl)}</strong>
                        <span> · {s.removed_trades} trade{s.removed_trades === 1 ? '' : 's'} filtered ({s.actual_wr.toFixed(0)}% → {s.simulated_wr.toFixed(0)}% WR)</span>
                      </p>
                      {onAskPrompt ? (
                        <Button
                          onClick={() => onAskPrompt(
                            `In my ${audit.range.label} audit, the rule "${s.title}" changed PnL by ${formatSignedUsd(s.delta_pnl)} (${s.removed_trades} trades filtered). How should I implement this rule step by step?`,
                          )}
                        >
                          Ask Advisor how to apply
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </GlassCard>
          ) : null}

          <GlassCard className="co-card" title="Edge Playbook · Trade More vs Stop Trading">
            <div className="co-body">
              <div className="co-playbook-split">
                <div className="co-edge-col">
                  <p className="co-sec__title">Best edges (≥{audit.edge_matrix.min_trades} trades)</p>
                  {audit.edge_matrix.trade_more.length ? (
                    <ul className="co-edge-list">
                      {audit.edge_matrix.trade_more.map((b) => (
                        <li key={b.key}>
                          <span>{b.label}</span>
                          <strong data-tone="good">{formatSignedUsd(b.pnl)}</strong>
                          <small>{b.trades}t · {b.win_rate.toFixed(0)}% WR</small>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="co-presession__muted">Not enough winning setups with ≥3 trades yet.</p>}
                </div>

                <div className="co-edge-col">
                  <p className="co-sec__title">Costliest bleeders (≥{audit.edge_matrix.min_trades} trades)</p>
                  {audit.edge_matrix.stop_trading.length ? (
                    <ul className="co-edge-list">
                      {audit.edge_matrix.stop_trading.map((b) => (
                        <li key={b.key}>
                          <span>{b.label}</span>
                          <strong data-tone="bad">{formatSignedUsd(b.pnl)}</strong>
                          <small>{b.trades}t · {b.win_rate.toFixed(0)}% WR</small>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="co-presession__muted">No repeating negative setups with ≥3 trades.</p>}
                </div>
              </div>

              {audit.edge_matrix.rows.length ? (
                <div className="co-table-wrap" tabIndex={0} role="region" aria-labelledby={matrixCaptionId}>
                  <table className="co-matrix">
                    <caption id={matrixCaptionId} className="co-sr-only">
                      Edge breakdown by symbol, session, and direction
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Setup</th>
                        <th scope="col">Trades</th>
                        <th scope="col">Win Rate</th>
                        <th scope="col">Expectancy</th>
                        <th scope="col">Net PnL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.edge_matrix.rows.map((r) => (
                        <tr key={r.key}>
                          <th scope="row">{r.label}</th>
                          <td>{r.trades} ({r.wins}W/{r.losses}L)</td>
                          <td>{r.win_rate.toFixed(1)}%</td>
                          <td data-tone={r.expectancy > 0 ? 'good' : r.expectancy < 0 ? 'bad' : 'neutral'}>
                            {formatSignedUsd(r.expectancy)}
                          </td>
                          <td data-tone={r.pnl > 0 ? 'good' : r.pnl < 0 ? 'bad' : 'neutral'}>
                            {formatSignedUsd(r.pnl)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </GlassCard>

          {prop ? (
            <GlassCard
              className="co-card"
              title="Prop-Firm & Survival Readiness"
              actions={<Badge tone={propBadge.tone}>{propBadge.label} · {prop.passed}/{prop.total}</Badge>}
            >
              <ul className="co-prop-list">
                {prop.checks.map((c) => (
                  <li key={c.id} className="co-prop-item" data-pass={c.pass ? 'yes' : 'no'}>
                    <span className="co-prop-mark" aria-hidden="true">{c.pass ? '✓' : '✕'}</span>
                    <div>
                      <p className="co-prop-label">{c.label}</p>
                      <p className="co-prop-detail">{c.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </GlassCard>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
