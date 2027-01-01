import { useEffect, useId, useMemo, useState } from 'react';
import { LuCopy, LuCrosshair, LuShieldAlert, LuTriangleAlert, LuX } from 'react-icons/lu';
import { storageGet, storageSet } from '../../../lib/storage';
import {
  DEFAULT_RISK_GUARD,
  evaluateDeskRiskGuard,
  findNewsGuard,
  lossStreakFromBrief,
  normalizeRiskGuard,
  RISK_GUARD_STORAGE_KEY,
} from '../../../lib/terminalRisk';
import ConfirmModal from '../../ui/ConfirmModal';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import Seg from '../../ui/Seg';
import Switch from '../../ui/Switch';

function readRiskGuard() {
  try {
    return normalizeRiskGuard(JSON.parse(storageGet('local', RISK_GUARD_STORAGE_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_RISK_GUARD };
  }
}

const ORDER_KINDS = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
];

const LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1];

function fmtPrice(val, digits = 2) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toFixed(Math.max(0, Math.min(6, digits)));
}

function fmtMoney(val, currency = 'USD', signed = false) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = signed && n > 0 ? '+' : n < 0 ? '-' : '';
  const sym = currency === 'USD' ? '$' : `${currency} `;
  return `${sign}${sym}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function makeClientOrderId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `fd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultPendingPrice(kind, side, bid, ask, spec, digits) {
  const ref = side === 'buy' ? ask : bid;
  if (!Number.isFinite(ref) || ref <= 0) return '';
  const step = Number(spec?.tick_size) > 0
    ? Number(spec.tick_size)
    : (Number(spec?.point) > 0 ? Number(spec.point) : 10 ** -digits);
  const spread = ask > bid && bid > 0 ? (ask - bid) : step * 20;
  const offset = Math.max(spread * 2, step * 30, ref * 0.0005);
  const needsBelow = (kind === 'limit' && side === 'buy') || (kind === 'stop' && side === 'sell');
  const raw = needsBelow ? ref - offset : ref + offset;
  const snapped = Math.round(raw / step) * step;
  return Math.max(step, snapped).toFixed(digits);
}

function isPendingPriceValid(kind, side, price, bid, ask) {
  if (!Number.isFinite(price) || price <= 0) return false;
  if (kind === 'limit' && side === 'buy') return ask <= 0 || price < ask;
  if (kind === 'limit' && side === 'sell') return bid <= 0 || price > bid;
  if (kind === 'stop' && side === 'buy') return ask <= 0 || price > ask;
  if (kind === 'stop' && side === 'sell') return bid <= 0 || price < bid;
  return true;
}

/**
 * Right-side Live MT5 Order Ticket with deterministic risk-first position sizing,
 * Finhub Desk Risk Shield (news blackout + tilt caution + max lot / daily loss), optional setup tagging,
 * and a default-ON confirmation safeguard.
 */
export default function OrderTicketPanel({
  symbolId,
  account,
  quote,
  spec,
  brief,
  todayPnl = 0,
  busy,
  confirmEnabled,
  onConfirmEnabledChange,
  draft,
  onDraftChange,
  sizing,
  pickTarget,
  onTogglePick,
  onDropBracket,
  onClearBracket,
  onPlaceOrder,
  onClosePanel,
  copyStatus = null,
  onOpenCopyTrader = null,
}) {
  const { side, orderKind, fixedLots, entryInput, slInput, tpInput } = draft;
  const [pendingSubmit, setPendingSubmit] = useState(null); // { payload, summary }
  const [riskGuard, setRiskGuard] = useState(readRiskGuard);
  const confirmLabelId = useId();

  // Clear pending confirm modal whenever the trader switches chart symbol
  useEffect(() => {
    setPendingSubmit(null);
  }, [symbolId]);

  const digits = Number(spec?.digits ?? quote?.digits ?? 2);
  const priceStep = Number(spec?.point) > 0 ? Number(spec.point) : 10 ** -digits;
  const bid = Number(quote?.bid) || 0;
  const ask = Number(quote?.ask) || 0;
  const liveEntry = side === 'buy' ? ask : bid;

  // Pre-fill a valid pending trigger price whenever switching to Limit/Stop while input is empty
  useEffect(() => {
    if (orderKind !== 'market' && !entryInput && liveEntry > 0) {
      const next = defaultPendingPrice(orderKind, side, bid, ask, spec, digits);
      if (next) onDraftChange({ entryInput: next });
    }
  }, [orderKind, side, entryInput, liveEntry, bid, ask, spec, digits, onDraftChange]);

  function handleSideChange(nextSide) {
    if (nextSide === side) return;
    if (orderKind !== 'market') {
      const cur = Number(entryInput) || 0;
      if (!isPendingPriceValid(orderKind, nextSide, cur, bid, ask)) {
        const nextPrice = defaultPendingPrice(orderKind, nextSide, bid, ask, spec, digits);
        onDraftChange({ side: nextSide, entryInput: nextPrice });
        return;
      }
    }
    onDraftChange({ side: nextSide });
  }

  function handleOrderKindChange(nextKind) {
    if (nextKind === orderKind) return;
    if (nextKind === 'market') {
      onDraftChange({ orderKind: 'market', entryInput: '' });
      return;
    }
    const cur = Number(entryInput) || 0;
    const nextPrice = isPendingPriceValid(nextKind, side, cur, bid, ask)
      ? entryInput
      : defaultPendingPrice(nextKind, side, bid, ask, spec, digits);
    onDraftChange({ orderKind: nextKind, entryInput: nextPrice });
  }

  const effectiveEntry = orderKind === 'market' ? liveEntry : (Number(entryInput) || 0);
  const slNum = Number(slInput) || 0;
  const tpNum = Number(tpInput) || 0;

  const newsGuard = useMemo(() => findNewsGuard(brief, symbolId), [brief, symbolId]);
  const lossStreak = lossStreakFromBrief(brief);
  const tiltLossStreak = lossStreak >= 2 ? lossStreak : 0;

  const tradeMode = String(account?.trade_mode || 'unknown').toLowerCase();
  const isLiveAccount = tradeMode === 'live';
  const currency = account?.currency || 'USD';
  const brokerSym = spec?.broker_symbol || quote?.broker_symbol || symbolId;
  const quoteError = quote?.error || '';

  const pendingPriceError = useMemo(() => {
    if (orderKind === 'market') return '';
    if (!effectiveEntry || effectiveEntry <= 0) return 'Enter a valid trigger price for pending order';
    if (orderKind === 'limit' && side === 'buy' && ask > 0 && effectiveEntry >= ask) {
      return `Buy Limit must be below current Ask (${fmtPrice(ask, digits)})`;
    }
    if (orderKind === 'limit' && side === 'sell' && bid > 0 && effectiveEntry <= bid) {
      return `Sell Limit must be above current Bid (${fmtPrice(bid, digits)})`;
    }
    if (orderKind === 'stop' && side === 'buy' && ask > 0 && effectiveEntry <= ask) {
      return `Buy Stop must be above current Ask (${fmtPrice(ask, digits)})`;
    }
    if (orderKind === 'stop' && side === 'sell' && bid > 0 && effectiveEntry >= bid) {
      return `Sell Stop must be below current Bid (${fmtPrice(bid, digits)})`;
    }
    return '';
  }, [orderKind, side, effectiveEntry, bid, ask, digits]);

  const riskGuardError = evaluateDeskRiskGuard({
    lots: sizing.lots,
    todayPnl,
    lossStreak,
    rules: riskGuard,
  });

  const blockingError = quoteError
    || pendingPriceError
    || (sizing.lots <= 0 ? (sizing.warning || 'Volume must be greater than 0') : '')
    || (slNum > 0 && !sizing.slValid ? sizing.warning : '')
    || (tpNum > 0 && !sizing.tpValid ? sizing.warning : '')
    || riskGuardError;

  function patchRiskGuard(field, raw) {
    const next = normalizeRiskGuard({ ...riskGuard, [field]: raw === '' ? 0 : raw });
    setRiskGuard(next);
    storageSet('local', RISK_GUARD_STORAGE_KEY, JSON.stringify(next));
  }

  const canSubmit = !busy && !blockingError && sizing.lots > 0 && (orderKind === 'market' ? liveEntry > 0 : effectiveEntry > 0);

  function buildOrderPayload() {
    const wireOrderType = orderKind === 'market' ? 'market' : `${side}_${orderKind}`;
    return {
      client_order_id: makeClientOrderId(),
      symbol: symbolId,
      side,
      order_type: wireOrderType,
      volume: sizing.lots,
      ...(orderKind !== 'market' ? { price: effectiveEntry } : {}),
      ...(slNum > 0 ? { sl: slNum } : {}),
      ...(tpNum > 0 ? { tp: tpNum } : {}),
    };
  }

  async function executeOrder(payload) {
    await onPlaceOrder(payload);
    setPendingSubmit(null);
    onDraftChange({ entryInput: '', slInput: '', tpInput: '' });
  }

  function handleTicketSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    const payload = buildOrderPayload();
    if (confirmEnabled) {
      setPendingSubmit({
        payload,
        summary: {
          side,
          orderKind,
          brokerSym,
          lots: sizing.lots,
          entry: effectiveEntry,
          sl: slNum,
          tp: tpNum,
          riskUsd: sizing.riskUsd,
          riskPct: sizing.riskPct,
          rr: sizing.rr,
        },
      });
      return;
    }
    void executeOrder(payload).catch(() => {});
  }

  const sideVerb = side === 'buy' ? 'Buy' : 'Sell';
  const kindSuffix = orderKind === 'market' ? 'Market' : orderKind === 'limit' ? `Limit @ ${fmtPrice(effectiveEntry, digits)}` : `Stop @ ${fmtPrice(effectiveEntry, digits)}`;

  return (
    <aside className="kc-ticket" aria-label="MT5 Order Ticket">
      <header className="kc-ticket__head">
        <div className="kc-ticket__symwrap">
          <span className="kc-ticket__sym">{symbolId}</span>
          {brokerSym && brokerSym.toUpperCase() !== symbolId.toUpperCase() ? (
            <span className="kc-ticket__alias" title="Resolved broker symbol">{brokerSym}</span>
          ) : null}
          <span className={`kc-mode-pill ${isLiveAccount ? 'kc-mode-pill--live' : 'kc-mode-pill--demo'}`}>
            {tradeMode === 'unknown' ? 'MT5' : tradeMode.toUpperCase()}
          </span>
        </div>
        <div className="kc-ticket__headright">
          {quote?.spread_points != null ? (
            <span className="kc-ticket__spread" title="Live broker spread">{quote.spread_points} pts</span>
          ) : null}
          <IconButton label="Hide order ticket" onClick={onClosePanel}>
            <LuX aria-hidden="true" />
          </IconButton>
        </div>
      </header>

      {/* Finhub Desk Risk Shield */}
      {newsGuard ? (
        <div className={`kc-shield ${newsGuard.level === 'active' ? 'kc-shield--bad' : 'kc-shield--warn'}`} role="status">
          <LuShieldAlert aria-hidden="true" />
          <div>
            <strong>
              {newsGuard.level === 'active'
                ? `NEWS BLACKOUT · ${newsGuard.currency}`
                : `HIGH-IMPACT NEWS IN ${newsGuard.diffMin}m · ${newsGuard.currency}`}
            </strong>
            <span>{newsGuard.title}{newsGuard.window ? ` (${newsGuard.window})` : ''}</span>
          </div>
        </div>
      ) : null}

      {tiltLossStreak ? (
        <div className="kc-shield kc-shield--warn" role="status">
          <LuTriangleAlert aria-hidden="true" />
          <div>
            <strong>Tilt Shield · {tiltLossStreak}L Streak</strong>
            <span>Keep risk fixed and avoid doubling size after consecutive losses.</span>
          </div>
        </div>
      ) : null}

      {riskGuardError ? (
        <div className="kc-shield kc-shield--bad" role="alert">
          <LuShieldAlert aria-hidden="true" />
          <div>
            <strong>RISK GUARD</strong>
            <span>{riskGuardError}</span>
          </div>
        </div>
      ) : null}

      <form className="kc-ticket__form" onSubmit={handleTicketSubmit}>
        <div className="kc-ticket__body">
          {/* Live Bid / Ask Side Selector */}
          <div className="kc-quotes" role="group" aria-label="Order side and live broker quotes">
            <button
              type="button"
              className={`kc-quote kc-quote--sell${side === 'sell' ? ' is-active' : ''}`}
              onClick={() => handleSideChange('sell')}
            >
              <span className="kc-quote__label">SELL · BID</span>
              <strong className="kc-quote__price">{fmtPrice(bid, digits)}</strong>
            </button>
            <button
              type="button"
              className={`kc-quote kc-quote--buy${side === 'buy' ? ' is-active' : ''}`}
              onClick={() => handleSideChange('buy')}
            >
              <span className="kc-quote__label">BUY · ASK</span>
              <strong className="kc-quote__price">{fmtPrice(ask, digits)}</strong>
            </button>
          </div>

          {/* Market / Limit / Stop */}
          <Seg label="Order type" options={ORDER_KINDS} value={orderKind} onChange={handleOrderKindChange} />

          {orderKind !== 'market' ? (
            <div className="kc-ticket__row">
              <label className="kc-ticket__lbl" htmlFor="kc-entry-price">
                <span>{side === 'buy' ? 'Buy' : 'Sell'} {orderKind === 'limit' ? 'Limit' : 'Stop'} Price</span>
                {liveEntry > 0 ? (
                  <button
                    type="button"
                    className="kc-ticket__link"
                    onClick={() => onDraftChange({ entryInput: defaultPendingPrice(orderKind, side, bid, ask, spec, digits) })}
                  >
                    Near market
                  </button>
                ) : null}
              </label>
              <div className="kc-input-pick">
                <Input
                  id="kc-entry-price"
                  type="number"
                  step={priceStep}
                  value={entryInput}
                  onChange={(e) => onDraftChange({ entryInput: e.target.value })}
                  placeholder={liveEntry > 0 ? liveEntry.toFixed(digits) : 'Entry price'}
                />
                <button
                  type="button"
                  className={`kc-pick-btn kc-pick-btn--entry${pickTarget?.kind === 'draft_entry' ? ' is-active' : ''}`}
                  aria-label="Pick trigger price on chart"
                  aria-pressed={pickTarget?.kind === 'draft_entry'}
                  title="Pick trigger price on chart"
                  onClick={() => onTogglePick?.('draft_entry')}
                >
                  <LuCrosshair aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Lot Size */}
          <div className="kc-ticket__section">
            <div className="kc-ticket__sec-head">
              <label className="kc-ticket__lbl" htmlFor="kc-lot-size">Lot Size</label>
              {spec ? (
                <span className="kc-ticket__hint">Step {spec.volume_step} · Min {spec.volume_min}</span>
              ) : null}
            </div>
            <div className="kc-sizer-input">
              <div className="kc-presets kc-presets--lots">
                {LOT_PRESETS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`kc-chip${Number(fixedLots) === l ? ' is-active' : ''}`}
                    onClick={() => onDraftChange({ fixedLots: String(l) })}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <Input
                id="kc-lot-size"
                type="number"
                min={spec?.volume_min ?? 0.01}
                max={spec?.volume_max ?? 100}
                step={spec?.volume_step ?? 0.01}
                value={fixedLots}
                onChange={(e) => onDraftChange({ fixedLots: e.target.value })}
              />
            </div>
          </div>

          {/* Stop Loss & Take Profit (2-way synced with draggable chart lines) */}
          <div className="kc-ticket__section">
            <div className="kc-ticket__sec-head">
              <span className="kc-ticket__lbl">Protection (SL / TP)</span>
              {slInput || tpInput ? (
                <button type="button" className="kc-ticket__link" onClick={onClearBracket}>
                  Clear lines
                </button>
              ) : (
                <button
                  type="button"
                  className="kc-chart-set-btn"
                  disabled={effectiveEntry <= 0}
                  onClick={onDropBracket}
                  title="Drop draggable SL & TP lines onto the chart"
                >
                  <LuCrosshair aria-hidden="true" />
                  <span>Set on chart</span>
                </button>
              )}
            </div>
            <div className="kc-sltp">
              <div className="kc-ticket__row">
                <label className="kc-ticket__lbl" htmlFor="kc-sl-price">
                  <span>Stop Loss</span>
                  {slInput ? (
                    <button type="button" className="kc-ticket__link" onClick={() => onDraftChange({ slInput: '' })}>Clear</button>
                  ) : null}
                </label>
                <div className="kc-input-pick">
                  <Input
                    id="kc-sl-price"
                    type="number"
                    step={priceStep}
                    value={slInput}
                    onChange={(e) => onDraftChange({ slInput: e.target.value })}
                    placeholder="Optional"
                  />
                  <button
                    type="button"
                    className={`kc-pick-btn kc-pick-btn--sl${pickTarget?.kind === 'draft_sl' ? ' is-active' : ''}`}
                    aria-label="Pick Stop Loss price on chart"
                    aria-pressed={pickTarget?.kind === 'draft_sl'}
                    title="Pick Stop Loss price on chart"
                    onClick={() => onTogglePick?.('draft_sl')}
                  >
                    <LuCrosshair aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="kc-ticket__row">
                <label className="kc-ticket__lbl" htmlFor="kc-tp-price">
                  <span>Take Profit</span>
                  {tpInput ? (
                    <button type="button" className="kc-ticket__link" onClick={() => onDraftChange({ tpInput: '' })}>Clear</button>
                  ) : null}
                </label>
                <div className="kc-input-pick">
                  <Input
                    id="kc-tp-price"
                    type="number"
                    step={priceStep}
                    value={tpInput}
                    onChange={(e) => onDraftChange({ tpInput: e.target.value })}
                    placeholder="Optional"
                  />
                  <button
                    type="button"
                    className={`kc-pick-btn kc-pick-btn--tp${pickTarget?.kind === 'draft_tp' ? ' is-active' : ''}`}
                    aria-label="Pick Take Profit price on chart"
                    aria-pressed={pickTarget?.kind === 'draft_tp'}
                    title="Pick Take Profit price on chart"
                    onClick={() => onTogglePick?.('draft_tp')}
                  >
                    <LuCrosshair aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Deterministic Risk Readout */}
          <div className="kc-calc" aria-live="polite">
            <div className="kc-calc__item">
              <span>Volume</span>
              <strong>{sizing.lots > 0 ? `${sizing.lots.toFixed(2)} lots` : '—'}</strong>
            </div>
            <div className="kc-calc__item">
              <span>Est. Risk</span>
              <strong className={sizing.riskUsd ? 'is-bad' : ''}>
                {sizing.riskUsd != null ? `${fmtMoney(-sizing.riskUsd, currency, true)}${sizing.riskPct != null ? ` (${sizing.riskPct}%)` : ''}` : '—'}
              </strong>
            </div>
            <div className="kc-calc__item">
              <span>Est. Reward</span>
              <strong className={sizing.rewardUsd ? 'is-good' : ''}>
                {sizing.rewardUsd != null ? fmtMoney(sizing.rewardUsd, currency, true) : '—'}
              </strong>
            </div>
            <div className="kc-calc__item">
              <span>R:R / Pts</span>
              <strong>
                {sizing.rr != null ? `1:${sizing.rr}` : '—'}
                {sizing.slPoints ? ` · ${sizing.slPoints}p` : ''}
              </strong>
            </div>
          </div>

          {blockingError || sizing.warning ? (
            <div className="kc-ticket__warn" role="alert">
              {blockingError || sizing.warning}
            </div>
          ) : null}
        </div>

        {/* Pinned footer: Copy status + Safety switch + Execute CTA */}
        <div className="kc-ticket__foot">
          {copyStatus?.totalRoutes > 0 ? (
            <div
              className="kc-copy-bar"
              data-state={copyStatus.paused ? 'paused' : copyStatus.activeCount > 0 ? 'live' : 'locked'}
            >
              <span className="kc-copy-bar__main">
                <LuCopy aria-hidden="true" />
                <span>
                  {copyStatus.paused
                    ? 'Copy trading paused'
                    : copyStatus.activeCount > 0
                      ? `Copying to ${copyStatus.activeCount} account${copyStatus.activeCount === 1 ? '' : 's'}${copyStatus.lockedCount > 0 ? ` (${copyStatus.lockedCount} disconnected)` : ''}`
                      : `${copyStatus.lockedCount} copier${copyStatus.lockedCount === 1 ? '' : 's'} disconnected`}
                </span>
              </span>
              {copyStatus.paused ? (
                <button
                  type="button"
                  className="kc-ticket__link"
                  onClick={() => copyStatus.setPaused(false)}
                >
                  Resume
                </button>
              ) : onOpenCopyTrader ? (
                <button
                  type="button"
                  className="kc-ticket__link"
                  onClick={onOpenCopyTrader}
                >
                  {copyStatus.activeCount > 0 ? 'Manage' : 'Reconnect'}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="kc-risk-guard">
            <div className="kc-risk-guard__head">
              <span>Risk guard</span>
              <span className="kc-ticket__hint">0 = off</span>
            </div>
            <div className="kc-risk-guard__grid">
              <label>
                Max lot
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={riskGuard.maxLot || ''}
                  placeholder="Off"
                  onChange={(e) => patchRiskGuard('maxLot', e.target.value)}
                />
              </label>
              <label>
                Daily loss {currency}
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={riskGuard.dailyLossUsd || ''}
                  placeholder="Off"
                  onChange={(e) => patchRiskGuard('dailyLossUsd', e.target.value)}
                />
              </label>
              <label>
                Stop after losses
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={riskGuard.stopAfterLosses || ''}
                  placeholder="Off"
                  onChange={(e) => patchRiskGuard('stopAfterLosses', e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="kc-ticket__confirm">
            <span id={confirmLabelId}>Confirm before sending</span>
            <Switch
              checked={confirmEnabled}
              onChange={onConfirmEnabledChange}
              labelledBy={confirmLabelId}
            />
          </div>

          <button
            type="submit"
            className={`kc-exec-btn kc-exec-btn--${side}`}
            disabled={!canSubmit}
          >
            {busy ? (
              <span className="kc-exec-btn__busy">
                <span className="kc-spin" aria-hidden="true" />
                Sending to MT5…
              </span>
            ) : `${sideVerb} ${sizing.lots > 0 ? sizing.lots.toFixed(2) : '—'} ${symbolId} · ${kindSuffix}`}
          </button>
        </div>
      </form>

      <ConfirmModal
        open={Boolean(pendingSubmit)}
        title={`Confirm ${pendingSubmit?.summary?.side === 'sell' ? 'Sell' : 'Buy'} Order (${isLiveAccount ? 'LIVE' : 'DEMO'})`}
        tone={isLiveAccount ? 'danger' : 'primary'}
        confirmLabel={`Send ${pendingSubmit?.summary?.side === 'sell' ? 'Sell' : 'Buy'} Order`}
        busyLabel="Executing…"
        onClose={() => setPendingSubmit(null)}
        onConfirm={() => executeOrder(pendingSubmit.payload)}
        message={pendingSubmit ? (
          <div className="kc-confirm-grid">
            <div><span>Account</span><strong>{account?.server} #{account?.login} ({tradeMode.toUpperCase()})</strong></div>
            <div><span>Instrument</span><strong>{pendingSubmit.summary.brokerSym}</strong></div>
            <div><span>Order</span><strong>{pendingSubmit.summary.side.toUpperCase()} {pendingSubmit.summary.lots.toFixed(2)} lots ({pendingSubmit.summary.orderKind.toUpperCase()})</strong></div>
            <div><span>Entry</span><strong>{fmtPrice(pendingSubmit.summary.entry, digits)}</strong></div>
            <div><span>Stop Loss</span><strong>{pendingSubmit.summary.sl > 0 ? fmtPrice(pendingSubmit.summary.sl, digits) : 'None'}</strong></div>
            <div><span>Take Profit</span><strong>{pendingSubmit.summary.tp > 0 ? fmtPrice(pendingSubmit.summary.tp, digits) : 'None'}</strong></div>
            {pendingSubmit.summary.riskUsd != null ? (
              <div><span>Est. Risk</span><strong>{fmtMoney(-pendingSubmit.summary.riskUsd, currency, true)} ({pendingSubmit.summary.riskPct}%)</strong></div>
            ) : null}
            {copyStatus?.totalRoutes > 0 ? (
              <div>
                <span>Copy Mirror</span>
                <strong>
                  {copyStatus.paused
                    ? 'Paused'
                    : copyStatus.activeCount > 0
                      ? copyStatus.activeNames.join(', ')
                      : `${copyStatus.lockedCount} disconnected (skipped)`}
                </strong>
              </div>
            ) : null}
          </div>
        ) : ''}
      />
    </aside>
  );
}
