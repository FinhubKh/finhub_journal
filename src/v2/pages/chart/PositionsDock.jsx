import { useState } from 'react';
import { LuCheck, LuPencil, LuX } from 'react-icons/lu';
import { CHART_SYMBOLS } from '../../../lib/chart/markets';
import { symbolMatchesChart } from '../../../lib/terminalRisk';
import ConfirmModal from '../../ui/ConfirmModal';

function fmtMoney(val, currency = 'USD', signed = false) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = signed && n > 0 ? '+' : n < 0 ? '-' : '';
  const sym = currency === 'USD' ? '$' : `${currency} `;
  return `${sign}${sym}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPrice(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1000) return n.toFixed(2);
  if (n >= 50) return n.toFixed(3);
  return n.toFixed(5);
}

function fmtTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

function chartIdForBrokerSymbol(brokerSym) {
  const hit = CHART_SYMBOLS.find((s) => symbolMatchesChart(brokerSym, s.id));
  return hit ? hit.id : null;
}

/**
 * Bottom Live MT5 Positions, Pending Orders, and Execution Audit Dock.
 */
export default function PositionsDock({
  account,
  positions = [],
  orders = [],
  executions = [],
  busyAction,
  confirmEnabled,
  onSelectSymbol,
  onModifyPosition,
  onMoveToBreakeven,
  onClosePosition,
  onCloseAllPositions,
  onCancelOrder,
  onCancelAllOrders,
}) {
  const [tab, setTab] = useState('positions'); // positions | orders | executions
  const [editing, setEditing] = useState(null); // { ticket, sl, tp }
  const [confirmClose, setConfirmClose] = useState(null); // { ticket, symbol, volume, partial }
  const [confirmBulk, setConfirmBulk] = useState(null); // 'positions' | 'orders'

  const currency = account?.currency || 'USD';
  const totalLots = positions.reduce((sum, p) => sum + (Number(p.volume) || 0), 0);
  const totalPnl = positions.reduce((sum, p) => sum + (Number(p.profit) || 0), 0);
  const bulkBusy = busyAction === 'close-all' || busyAction === 'cancel-all';

  function startEdit(pos) {
    setEditing({
      ticket: pos.ticket,
      sl: pos.sl > 0 ? String(pos.sl) : '',
      tp: pos.tp > 0 ? String(pos.tp) : '',
    });
  }

  async function saveEdit() {
    if (!editing) return;
    const sl = editing.sl === '' ? 0 : Number(editing.sl);
    const tp = editing.tp === '' ? 0 : Number(editing.tp);
    await onModifyPosition(editing.ticket, { sl, tp });
    setEditing(null);
  }

  function requestClose(pos, partial = false) {
    const vol = partial ? Math.floor((Number(pos.volume) / 2) * 100) / 100 : null;
    if (partial && (!vol || vol < 0.01)) return;
    if (confirmEnabled) {
      setConfirmClose({ ticket: pos.ticket, symbol: pos.symbol, volume: vol, fullVolume: pos.volume, partial });
      return;
    }
    void onClosePosition(pos.ticket, vol ? { volume: vol } : {}).catch(() => {});
  }

  function requestCloseAll() {
    if (!positions.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('positions');
      return;
    }
    void onCloseAllPositions?.(positions).catch(() => {});
  }

  function requestCancelAll() {
    if (!orders.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('orders');
      return;
    }
    void onCancelAllOrders?.(orders).catch(() => {});
  }

  return (
    <section className="kc-dock" aria-label="Live MT5 positions and account status">
      <div className="kc-dock__bar">
        <div className="kc-dock__tabs" role="tablist" aria-label="Terminal views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'positions'}
            className={`kc-dock__tab${tab === 'positions' ? ' is-active' : ''}`}
            onClick={() => setTab('positions')}
          >
            Positions <span className="kc-dock__count">{positions.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'orders'}
            className={`kc-dock__tab${tab === 'orders' ? ' is-active' : ''}`}
            onClick={() => setTab('orders')}
          >
            Pending <span className="kc-dock__count">{orders.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'executions'}
            className={`kc-dock__tab${tab === 'executions' ? ' is-active' : ''}`}
            onClick={() => setTab('executions')}
          >
            Executions <span className="kc-dock__count">{executions.length}</span>
          </button>
        </div>

        {tab === 'positions' && positions.length > 0 && onCloseAllPositions ? (
          <div className="kc-dock__bulk">
            <button
              type="button"
              className="kc-close-all-btn"
              disabled={bulkBusy}
              onClick={requestCloseAll}
            >
              {busyAction === 'close-all' ? (
                <>
                  <span className="kc-spin" aria-hidden="true" />
                  <span>Closing all…</span>
                </>
              ) : (
                <>
                  <LuX aria-hidden="true" />
                  <span>Close All{positions.length > 1 ? ` (${positions.length})` : ''}</span>
                </>
              )}
            </button>
          </div>
        ) : null}

        {tab === 'orders' && orders.length > 0 && onCancelAllOrders ? (
          <div className="kc-dock__bulk">
            <button
              type="button"
              className="kc-close-all-btn"
              disabled={bulkBusy}
              onClick={requestCancelAll}
            >
              {busyAction === 'cancel-all' ? (
                <>
                  <span className="kc-spin" aria-hidden="true" />
                  <span>Canceling…</span>
                </>
              ) : (
                <>
                  <LuX aria-hidden="true" />
                  <span>Cancel All{orders.length > 1 ? ` (${orders.length})` : ''}</span>
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>

      <div className="kc-dock__scroll">
        {tab === 'positions' ? (
          positions.length ? (
            <table className="kc-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Side</th>
                  <th className="is-num">Lots</th>
                  <th className="is-num">Entry</th>
                  <th className="is-num">Current</th>
                  <th className="is-num">SL</th>
                  <th className="is-num">TP</th>
                  <th className="is-num">P&amp;L</th>
                  <th className="is-act">Actions</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((pos) => {
                  const isEditing = editing?.ticket === pos.ticket;
                  const rowBusy = bulkBusy || busyAction === `mod-${pos.ticket}` || busyAction === `close-${pos.ticket}`;
                  const chartMatch = chartIdForBrokerSymbol(pos.symbol);
                  const canBe = pos.profit > 0 && Math.abs((pos.sl || 0) - pos.price_open) > 1e-6;
                  const canHalf = Number(pos.volume) >= 0.02;
                  function requestCloseAll() {
    if (!positions.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('positions');
      return;
    }
    void onCloseAllPositions?.(positions).catch(() => {});
  }

  function requestCancelAll() {
    if (!orders.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('orders');
      return;
    }
    void onCancelAllOrders?.(orders).catch(() => {});
  }

  return (
                    <tr key={pos.ticket}>
                      <td>
                        {chartMatch ? (
                          <button type="button" className="kc-table__sym" onClick={() => onSelectSymbol(chartMatch)}>
                            {pos.symbol}
                          </button>
                        ) : (
                          <strong>{pos.symbol}</strong>
                        )}
                      </td>
                      <td>
                        <span className={`kc-side-tag kc-side-tag--${pos.side}`}>
                          {pos.side.toUpperCase()}
                        </span>
                      </td>
                      <td className="is-num">{Number(pos.volume).toFixed(2)}</td>
                      <td className="is-num">{fmtPrice(pos.price_open)}</td>
                      <td className="is-num">{fmtPrice(pos.price_current)}</td>
                      <td className="is-num">
                        {isEditing ? (
                          <input
                            className="kc-inline-num"
                            type="number"
                            step="any"
                            value={editing.sl}
                            onChange={(e) => setEditing((cur) => ({ ...cur, sl: e.target.value }))}
                            placeholder="0"
                            aria-label="Stop Loss"
                          />
                        ) : fmtPrice(pos.sl)}
                      </td>
                      <td className="is-num">
                        {isEditing ? (
                          <input
                            className="kc-inline-num"
                            type="number"
                            step="any"
                            value={editing.tp}
                            onChange={(e) => setEditing((cur) => ({ ...cur, tp: e.target.value }))}
                            placeholder="0"
                            aria-label="Take Profit"
                          />
                        ) : fmtPrice(pos.tp)}
                      </td>
                      <td className={`is-num ${pos.profit > 0 ? 'is-good' : pos.profit < 0 ? 'is-bad' : ''}`}>
                        <strong>{fmtMoney(pos.profit, currency, true)}</strong>
                      </td>
                      <td className="is-act">
                        <div className="kc-row-acts">
                          {isEditing ? (
                            <>
                              <button type="button" className="kc-act-btn kc-act-btn--good" disabled={rowBusy} onClick={() => void saveEdit().catch(() => {})} title="Save SL/TP">
                                <LuCheck aria-hidden="true" />
                              </button>
                              <button type="button" className="kc-act-btn" disabled={rowBusy} onClick={() => setEditing(null)} title="Cancel">
                                <LuX aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button type="button" className="kc-act-btn" disabled={rowBusy} onClick={() => startEdit(pos)} title="Edit SL/TP">
                                <LuPencil aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="kc-act-btn"
                                disabled={rowBusy || !canBe}
                                onClick={() => void onMoveToBreakeven(pos).catch(() => {})}
                                title={canBe ? 'Move Stop Loss to Breakeven' : 'Position must be in profit to move SL to BE'}
                              >
                                BE
                              </button>
                              <button
                                type="button"
                                className="kc-act-btn"
                                disabled={rowBusy || !canHalf}
                                onClick={() => requestClose(pos, true)}
                                title={canHalf ? 'Close 50% of position' : 'Volume too small to split'}
                              >
                                50%
                              </button>
                              <button
                                type="button"
                                className="kc-act-btn kc-act-btn--bad"
                                disabled={rowBusy}
                                onClick={() => requestClose(pos, false)}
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
          ) : (
            <div className="kc-dock__empty">No open positions on this MT5 account.</div>
          )
        ) : tab === 'orders' ? (
          orders.length ? (
            <table className="kc-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Type</th>
                  <th className="is-num">Lots</th>
                  <th className="is-num">Trigger</th>
                  <th className="is-num">SL</th>
                  <th className="is-num">TP</th>
                  <th>Comment</th>
                  <th className="is-act">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((ord) => {
                  const rowBusy = bulkBusy || busyAction === `cancel-${ord.ticket}`;
                  function requestCloseAll() {
    if (!positions.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('positions');
      return;
    }
    void onCloseAllPositions?.(positions).catch(() => {});
  }

  function requestCancelAll() {
    if (!orders.length || bulkBusy) return;
    if (confirmEnabled) {
      setConfirmBulk('orders');
      return;
    }
    void onCancelAllOrders?.(orders).catch(() => {});
  }

  return (
                    <tr key={ord.ticket}>
                      <td><strong>{ord.symbol}</strong></td>
                      <td>
                        <span className={`kc-side-tag kc-side-tag--${ord.side}`}>
                          {String(ord.order_type || '').replace('_', ' ').toUpperCase()}
                        </span>
                      </td>
                      <td className="is-num">{Number(ord.volume).toFixed(2)}</td>
                      <td className="is-num">{fmtPrice(ord.price_open)}</td>
                      <td className="is-num">{fmtPrice(ord.sl)}</td>
                      <td className="is-num">{fmtPrice(ord.tp)}</td>
                      <td className="kc-table__muted">{ord.comment || '—'}</td>
                      <td className="is-act">
                        <button
                          type="button"
                          className="kc-act-btn kc-act-btn--bad"
                          disabled={rowBusy}
                          onClick={() => void onCancelOrder(ord.ticket).catch(() => {})}
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="kc-dock__empty">No pending limit or stop orders.</div>
          )
        ) : executions.length ? (
          <table className="kc-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Symbol</th>
                <th>Side</th>
                <th className="is-num">Lots</th>
                <th className="is-num">Fill</th>
                <th>Setup</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((ex) => (
                <tr key={ex.id}>
                  <td className="kc-table__muted">{fmtTime(ex.created_at)}</td>
                  <td>{ex.action}</td>
                  <td><strong>{ex.broker_symbol || ex.symbol}</strong></td>
                  <td>
                    {ex.side ? (
                      <span className={`kc-side-tag kc-side-tag--${ex.side}`}>{ex.side.toUpperCase()}</span>
                    ) : '—'}
                  </td>
                  <td className="is-num">{ex.volume != null ? Number(ex.volume).toFixed(2) : '—'}</td>
                  <td className="is-num">{fmtPrice(ex.filled_price || ex.requested_price)}</td>
                  <td className="kc-table__muted">{ex.setup_tag || '—'}</td>
                  <td>
                    <span
                      className={`kc-exec-status kc-exec-status--${ex.status === 'rejected' ? 'bad' : 'good'}`}
                      title={ex.error || ''}
                    >
                      {ex.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="kc-dock__empty">No terminal executions logged yet for this account.</div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmClose)}
        title={confirmClose?.partial ? 'Confirm Partial Close (50%)' : 'Confirm Close Position'}
        tone="danger"
        confirmLabel={confirmClose?.partial ? `Close ${confirmClose.volume} lots` : 'Close Position'}
        busyLabel="Closing…"
        onClose={() => setConfirmClose(null)}
        onConfirm={async () => {
          const target = confirmClose;
          await onClosePosition(target.ticket, target.volume ? { volume: target.volume } : {});
          setConfirmClose(null);
        }}
        message={confirmClose
          ? `${confirmClose.partial ? `Partially close ${confirmClose.volume} of ${confirmClose.fullVolume} lots` : `Close full ${confirmClose.fullVolume} lots`} on ${confirmClose.symbol} (#${confirmClose.ticket}) at market price?`
          : ''}
      />
      <ConfirmModal
        open={Boolean(confirmBulk)}
        title={confirmBulk === 'orders' ? `Cancel All Pending Orders (${orders.length})` : `Close All Open Positions (${positions.length})`}
        tone="danger"
        confirmLabel={confirmBulk === 'orders' ? `Cancel All (${orders.length})` : `Close All (${positions.length})`}
        busyLabel={confirmBulk === 'orders' ? 'Canceling…' : 'Closing all…'}
        onClose={() => setConfirmBulk(null)}
        onConfirm={async () => {
          const kind = confirmBulk;
          if (kind === 'orders') {
            await onCancelAllOrders?.(orders);
          } else {
            await onCloseAllPositions?.(positions);
          }
          setConfirmBulk(null);
        }}
        message={confirmBulk === 'orders' ? (
          `Cancel all ${orders.length} pending limit/stop order${orders.length === 1 ? '' : 's'} on this MT5 account?`
        ) : confirmBulk === 'positions' ? (
          <div className="kc-confirm-grid">
            <div><span>Open Positions</span><strong>{positions.length}</strong></div>
            <div><span>Total Volume</span><strong>{totalLots.toFixed(2)} lots</strong></div>
            <div>
              <span>Est. Floating P&amp;L</span>
              <strong className={totalPnl >= 0 ? 'is-good' : 'is-bad'}>
                {fmtMoney(totalPnl, currency, true)}
              </strong>
            </div>
          </div>
        ) : ''}
      />
    </section>
  );
}
