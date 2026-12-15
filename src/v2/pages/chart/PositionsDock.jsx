import { useState } from 'react';
import { LuCheck, LuLock, LuPencil, LuX } from 'react-icons/lu';
import { CHART_SYMBOLS } from '../../../lib/chart/markets';
import { symbolMatchesChart } from '../../../lib/terminalRisk';
import { Button } from '../../ui/Button';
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
  session,
  wsStatus,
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
  onCancelOrder,
  onSwitchAccount,
  onLock,
}) {
  const [tab, setTab] = useState('positions'); // positions | orders | executions
  const [editing, setEditing] = useState(null); // { ticket, sl, tp }
  const [confirmClose, setConfirmClose] = useState(null); // { ticket, symbol, volume, partial }

  const currency = account?.currency || 'USD';
  const floatingPnl = Number(account?.profit ?? 0);
  const tradeMode = String(account?.trade_mode || session?.tradeMode || 'mt5').toLowerCase();
  const isLive = tradeMode === 'live';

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

        <div className="kc-dock__stats">
          <span className="kc-dock__acct">
            <span className={`kc-ws-dot kc-ws-dot--${wsStatus}`} aria-hidden="true" />
            <strong>{session?.accountName || `MT5 ${account?.login || ''}`}</strong>
            <span className={`kc-mode-pill ${isLive ? 'kc-mode-pill--live' : 'kc-mode-pill--demo'}`}>
              {tradeMode.toUpperCase()}
            </span>
          </span>
          <span className="kc-dock__metric"><em>Bal</em> <strong>{fmtMoney(account?.balance, currency)}</strong></span>
          <span className="kc-dock__metric"><em>Eq</em> <strong>{fmtMoney(account?.equity, currency)}</strong></span>
          <span className="kc-dock__metric">
            <em>P&amp;L</em>{' '}
            <strong className={floatingPnl > 0 ? 'is-good' : floatingPnl < 0 ? 'is-bad' : ''}>
              {fmtMoney(floatingPnl, currency, true)}
            </strong>
          </span>
          <span className="kc-dock__metric kc-dock__metric--hide-sm">
            <em>Free</em> <strong>{fmtMoney(account?.margin_free, currency)}</strong>
          </span>
          {Number(account?.margin_level) > 0 ? (
            <span className="kc-dock__metric kc-dock__metric--hide-sm">
              <em>Margin</em> <strong>{Number(account.margin_level).toFixed(0)}%</strong>
            </span>
          ) : null}
          {onSwitchAccount ? (
            <Button variant="ghost" className="kc-dock__lock" onClick={onSwitchAccount} title="Switch MT5 Trade Account">
              Switch
            </Button>
          ) : null}
          <Button variant="ghost" className="kc-dock__lock" onClick={onLock} title="Lock terminal & wipe RAM session">
            <LuLock aria-hidden="true" /> Lock
          </Button>
        </div>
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
                  const rowBusy = busyAction === `mod-${pos.ticket}` || busyAction === `close-${pos.ticket}`;
                  const chartMatch = chartIdForBrokerSymbol(pos.symbol);
                  const canBe = pos.profit > 0 && Math.abs((pos.sl || 0) - pos.price_open) > 1e-6;
                  const canHalf = Number(pos.volume) >= 0.02;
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
                  const rowBusy = busyAction === `cancel-${ord.ticket}`;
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
    </section>
  );
}
