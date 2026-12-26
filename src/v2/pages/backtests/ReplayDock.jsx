import { memo, useId, useMemo, useState } from 'react';
import { LuCheck, LuPencil, LuSave, LuX } from 'react-icons/lu';
import { positionFloatingPnl } from '../../../lib/backtestReplay/replayEngine';
import { Button } from '../../ui/Button';

/** Lightweight live equity sparkline (zero charting library overhead). */
function EquitySparkline({ points, initialBalance }) {
  const geom = useMemo(() => {
    const vals = (points || []).map((p) => Number(p?.equity)).filter(Number.isFinite);
    if (vals.length < 2) return null;
    const minVal = Math.min(initialBalance, ...vals);
    const maxVal = Math.max(initialBalance, ...vals);
    const span = Math.max(1, maxVal - minVal);
    const w = 260;
    const h = 54;
    const padY = 5;
    const toY = (v) => padY + ((maxVal - v) / span) * (h - padY * 2);
    const coords = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * w;
      return `${x.toFixed(1)},${toY(v).toFixed(1)}`;
    });
    const baseY = toY(initialBalance);
    const lastVal = vals[vals.length - 1];
    return {
      w,
      h,
      line: coords.join(' '),
      area: `0,${h} ${coords.join(' ')} ${w},${h}`,
      baseY: baseY.toFixed(1),
      positive: lastVal >= initialBalance,
      minVal,
      maxVal,
    };
  }, [points, initialBalance]);

  if (!geom) {
    return (
      <div className="rp-spark rp-spark--empty">
        <span>Equity curve appears as you replay trades</span>
      </div>
    );
  }

  return (
    <div className="rp-spark" data-tone={geom.positive ? 'good' : 'bad'}>
      <div className="rp-spark__head">
        <span>Live Equity Curve</span>
        <span className="rp-num">
          {fmtMoney(geom.minVal)} — {fmtMoney(geom.maxVal)}
        </span>
      </div>
      <svg viewBox={`0 0 ${geom.w} ${geom.h}`} className="rp-spark__svg" role="img" aria-label="Replay equity curve">
        <line x1="0" x2={geom.w} y1={geom.baseY} y2={geom.baseY} className="rp-spark__base" />
        <polygon points={geom.area} className="rp-spark__area" />
        <polyline points={geom.line} className="rp-spark__line" />
      </svg>
    </div>
  );
}

function fmtMoney(val, signed = false) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = signed && n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPrice(val, digits = 2) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toFixed(Math.max(0, Math.min(6, digits)));
}

function fmtBarTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function reasonLabel(reason) {
  if (reason === 'tp') return 'TP';
  if (reason === 'sl') return 'SL';
  if (reason === 'partial') return 'Partial';
  if (reason === 'close_all') return 'Close All';
  return 'Manual';
}

/**
 * Bottom Replay Dock: Open Positions, Pending Orders, Closed Trade Ledger, and Live Session Stats.
 */
const ReplayDock = memo(function ReplayDock({
  state,
  quote,
  spec,
  stats,
  onModifyPosition,
  onMoveToBreakeven,
  onClosePosition,
  onCloseAll,
  onCancelOrder,
  onCancelAllOrders,
  onOpenSave,
}) {
  const [tab, setTab] = useState('positions');
  const [editing, setEditing] = useState(null); // { id, sl, tp }
  const idPrefix = useId();
  const digits = spec?.digits ?? 2;

  const positions = state.positions || [];
  const orders = state.pendingOrders || [];
  const closed = state.closedTrades || [];

  function startEdit(pos) {
    setEditing({
      id: pos.id,
      sl: pos.sl > 0 ? String(pos.sl) : '',
      tp: pos.tp > 0 ? String(pos.tp) : '',
    });
  }

  function saveEdit() {
    if (!editing) return;
    onModifyPosition(editing.id, {
      sl: editing.sl === '' ? 0 : Number(editing.sl),
      tp: editing.tp === '' ? 0 : Number(editing.tp),
    });
    setEditing(null);
  }

  const pfText = stats.profitFactorInfinite
    ? '∞'
    : stats.profitFactor != null
      ? stats.profitFactor.toFixed(2)
      : '—';

  return (
    <section className="rp-dock v2-glass" aria-label="Replay positions and statistics">
      <div className="rp-dock__bar">
        <div className="rp-tabs" role="tablist" aria-label="Replay ledger views">
          {[
            { id: 'positions', label: 'Positions', count: positions.length },
            { id: 'orders', label: 'Orders', count: orders.length },
            { id: 'trades', label: 'Closed Trades', count: closed.length },
            { id: 'stats', label: 'Session Stats', count: null },
          ].map((t) => (
            <button
              key={t.id}
              id={`${idPrefix}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="rp-tab"
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              {t.count != null ? <span className="rp-tab__count rp-num">{t.count}</span> : null}
            </button>
          ))}
        </div>

        <div className="rp-dock__summary">
          <span>
            Balance <strong className="rp-num">{fmtMoney(stats.balance)}</strong>
          </span>
          <span>
            Equity <strong className="rp-num">{fmtMoney(stats.equity)}</strong>
          </span>
          <span>
            Floating{' '}
            <strong className="rp-num" data-tone={stats.floatingPnl > 0 ? 'good' : stats.floatingPnl < 0 ? 'bad' : undefined}>
              {fmtMoney(stats.floatingPnl, true)}
            </strong>
          </span>
          <span>
            Net{' '}
            <strong className="rp-num" data-tone={stats.netPnl > 0 ? 'good' : stats.netPnl < 0 ? 'bad' : undefined}>
              {fmtMoney(stats.netPnl, true)} ({stats.returnPct >= 0 ? '+' : ''}{stats.returnPct.toFixed(2)}%)
            </strong>
          </span>
          <span>
            WR <strong className="rp-num">{stats.totalTrades ? `${stats.winRate}%` : '—'}</strong>
          </span>
          <span>
            PF <strong className="rp-num">{pfText}</strong>
          </span>

          {tab === 'positions' && positions.length > 0 ? (
            <button type="button" className="rp-dock__danger" onClick={onCloseAll}>
              Close all ({positions.length})
            </button>
          ) : null}
          {tab === 'orders' && orders.length > 0 ? (
            <button type="button" className="rp-dock__danger" onClick={onCancelAllOrders}>
              Cancel all ({orders.length})
            </button>
          ) : null}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-positions`}
        hidden={tab !== 'positions'}
        className="rp-dock__panel"
      >
        <div className="rp-dock__inner">
          {positions.length === 0 ? (
            <p className="rp-dock__empty">No open positions. Place a Buy or Sell order in the ticket to start backtesting.</p>
          ) : (
            <div className="rp-tablewrap" tabIndex={0} role="region" aria-label="Open simulated positions">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Side</th>
                    <th className="is-num">Lots</th>
                    <th className="is-num">Entry</th>
                    <th className="is-num">Mark</th>
                    <th className="is-num">SL</th>
                    <th className="is-num">TP</th>
                    <th className="is-num">Floating P&amp;L</th>
                    <th className="is-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((pos) => {
                    const pnl = positionFloatingPnl(pos, quote);
                    const mark = pos.side === 'buy' ? quote?.bid : quote?.ask;
                    const isEditing = editing?.id === pos.id;
                    const canPartial = pos.volume >= 0.02;
                    const canBe = pnl > 0 && pos.sl !== pos.openPrice;
                    return (
                      <tr key={pos.id}>
                        <td>
                          <span className={`rp-badge rp-badge--${pos.side}`}>{pos.side.toUpperCase()}</span>
                        </td>
                        <td className="is-num rp-num">{pos.volume.toFixed(2)}</td>
                        <td className="is-num rp-num">{fmtPrice(pos.openPrice, digits)}</td>
                        <td className="is-num rp-num">{fmtPrice(mark, digits)}</td>
                        <td className="is-num rp-num">
                          {isEditing ? (
                            <input
                              type="number"
                              className="rp-inline-in"
                              value={editing.sl}
                              step={spec?.point || 0.01}
                              aria-label="Edit stop loss"
                              onChange={(e) => setEditing((cur) => ({ ...cur, sl: e.target.value }))}
                            />
                          ) : (
                            fmtPrice(pos.sl, digits)
                          )}
                        </td>
                        <td className="is-num rp-num">
                          {isEditing ? (
                            <input
                              type="number"
                              className="rp-inline-in"
                              value={editing.tp}
                              step={spec?.point || 0.01}
                              aria-label="Edit take profit"
                              onChange={(e) => setEditing((cur) => ({ ...cur, tp: e.target.value }))}
                            />
                          ) : (
                            fmtPrice(pos.tp, digits)
                          )}
                        </td>
                        <td className="is-num rp-num" data-tone={pnl > 0 ? 'good' : pnl < 0 ? 'bad' : undefined}>
                          {fmtMoney(pnl, true)}
                        </td>
                        <td className="is-right">
                          <div className="rp-rowacts">
                            {isEditing ? (
                              <>
                                <button type="button" className="rp-act rp-act--good" onClick={saveEdit} title="Save SL/TP">
                                  <LuCheck aria-hidden="true" />
                                </button>
                                <button type="button" className="rp-act" onClick={() => setEditing(null)} title="Cancel">
                                  <LuX aria-hidden="true" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button type="button" className="rp-act" onClick={() => startEdit(pos)} title="Edit SL/TP">
                                  <LuPencil aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="rp-act"
                                  disabled={!canBe}
                                  onClick={() => onMoveToBreakeven(pos.id)}
                                  title="Move stop loss to breakeven"
                                >
                                  BE
                                </button>
                                {canPartial ? (
                                  <button
                                    type="button"
                                    className="rp-act"
                                    onClick={() => onClosePosition(pos.id, Math.floor((pos.volume / 2) * 100) / 100)}
                                    title="Close 50% of position"
                                  >
                                    50%
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className="rp-act rp-act--bad"
                                  onClick={() => onClosePosition(pos.id, null)}
                                >
                                  Close
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-orders`}
        hidden={tab !== 'orders'}
        className="rp-dock__panel"
      >
        <div className="rp-dock__inner">
          {orders.length === 0 ? (
            <p className="rp-dock__empty">No pending Limit or Stop orders.</p>
          ) : (
            <div className="rp-tablewrap" tabIndex={0} role="region" aria-label="Pending simulated orders">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th className="is-num">Lots</th>
                    <th className="is-num">Trigger</th>
                    <th className="is-num">SL</th>
                    <th className="is-num">TP</th>
                    <th>Created</th>
                    <th className="is-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td>
                        <span className={`rp-badge rp-badge--${ord.side}`}>
                          {ord.side.toUpperCase()} {ord.orderType.toUpperCase()}
                        </span>
                      </td>
                      <td className="is-num rp-num">{ord.volume.toFixed(2)}</td>
                      <td className="is-num rp-num">{fmtPrice(ord.triggerPrice, digits)}</td>
                      <td className="is-num rp-num">{fmtPrice(ord.sl, digits)}</td>
                      <td className="is-num rp-num">{fmtPrice(ord.tp, digits)}</td>
                      <td>{fmtBarTime(ord.createdTime)}</td>
                      <td className="is-right">
                        <button type="button" className="rp-act rp-act--bad" onClick={() => onCancelOrder(ord.id)}>
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-trades`}
        hidden={tab !== 'trades'}
        className="rp-dock__panel"
      >
        <div className="rp-dock__inner">
          {closed.length === 0 ? (
            <p className="rp-dock__empty">Completed trades appear here with R-multiples, exit reasons, and session tags.</p>
          ) : (
            <div className="rp-tablewrap" tabIndex={0} role="region" aria-label="Closed replay trades">
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Closed</th>
                    <th>Side</th>
                    <th className="is-num">Lots</th>
                    <th className="is-num">Entry → Exit</th>
                    <th>Exit</th>
                    <th>Session</th>
                    <th className="is-num">R</th>
                    <th className="is-num">P&amp;L</th>
                  </tr>
                </thead>
                <tbody>
                  {[...closed].reverse().map((t) => (
                    <tr key={`${t.id}-${t.closeTime}`}>
                      <td>{fmtBarTime(t.closeTime)}</td>
                      <td>
                        <span className={`rp-badge rp-badge--${t.side}`}>{t.side.toUpperCase()}</span>
                      </td>
                      <td className="is-num rp-num">{t.volume.toFixed(2)}</td>
                      <td className="is-num rp-num">
                        {fmtPrice(t.openPrice, digits)} → {fmtPrice(t.closePrice, digits)}
                      </td>
                      <td>
                        <span className="rp-reason">{reasonLabel(t.closeReason)}</span>
                      </td>
                      <td>{t.session}</td>
                      <td className="is-num rp-num" data-tone={t.rMultiple > 0 ? 'good' : t.rMultiple < 0 ? 'bad' : undefined}>
                        {t.rMultiple != null ? `${t.rMultiple >= 0 ? '+' : ''}${t.rMultiple.toFixed(2)}R` : '—'}
                      </td>
                      <td className="is-num rp-num" data-tone={t.pnlUsd > 0 ? 'good' : t.pnlUsd < 0 ? 'bad' : undefined}>
                        {fmtMoney(t.pnlUsd, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-stats`}
        hidden={tab !== 'stats'}
        className="rp-dock__panel"
      >
        <div className="rp-dock__inner rp-stats">
          <div className="rp-stats__layout">
            <EquitySparkline points={state.equityCurve} initialBalance={state.initialBalance} />
            <div className="rp-stats__grid">
            <div className="rp-stat">
              <span>Net P&amp;L</span>
              <strong className="rp-num" data-tone={stats.netPnl > 0 ? 'good' : stats.netPnl < 0 ? 'bad' : undefined}>
                {fmtMoney(stats.netPnl, true)} ({stats.returnPct >= 0 ? '+' : ''}{stats.returnPct.toFixed(2)}%)
              </strong>
            </div>
            <div className="rp-stat">
              <span>Win Rate</span>
              <strong className="rp-num">
                {stats.totalTrades ? `${stats.winRate}% (${stats.wins}W / ${stats.losses}L)` : '—'}
              </strong>
            </div>
            <div className="rp-stat">
              <span>Profit Factor</span>
              <strong className="rp-num">{pfText}</strong>
            </div>
            <div className="rp-stat">
              <span>Expectancy</span>
              <strong className="rp-num" data-tone={stats.expectancy > 0 ? 'good' : stats.expectancy < 0 ? 'bad' : undefined}>
                {stats.totalTrades ? fmtMoney(stats.expectancy, true) : '—'}
              </strong>
            </div>
            <div className="rp-stat">
              <span>Avg R</span>
              <strong className="rp-num" data-tone={stats.avgR > 0 ? 'good' : stats.avgR < 0 ? 'bad' : undefined}>
                {stats.avgR != null ? `${stats.avgR >= 0 ? '+' : ''}${stats.avgR.toFixed(2)}R` : '—'}
              </strong>
            </div>
            <div className="rp-stat">
              <span>Max Drawdown</span>
              <strong className="rp-num" data-tone={stats.maxDrawdownUsd > 0 ? 'bad' : undefined}>
                {stats.maxDrawdownUsd > 0 ? `-$${stats.maxDrawdownUsd.toFixed(2)} (${stats.maxDrawdownPct}%)` : '$0.00'}
              </strong>
            </div>
            <div className="rp-stat">
              <span>Best / Worst</span>
              <strong className="rp-num">
                {stats.totalTrades ? `${fmtMoney(stats.bestTrade, true)} / ${fmtMoney(stats.worstTrade, true)}` : '—'}
              </strong>
            </div>
            <div className="rp-stat">
              <span>Long / Short WR</span>
              <strong className="rp-num">
                {stats.longCount}L ({stats.longWr}%) · {stats.shortCount}S ({stats.shortWr}%)
              </strong>
            </div>
            </div>
          </div>
          <div className="rp-stats__cta">
            <Button variant="primary" disabled={stats.totalTrades === 0} onClick={onOpenSave}>
              <LuSave aria-hidden="true" />
              Save session to Strategy Lab
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
});

export default ReplayDock;
