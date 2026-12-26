import { memo, useMemo } from 'react';
import { LuCrosshair, LuSlidersHorizontal, LuX } from 'react-icons/lu';
import Input from '../../ui/Input';
import Seg from '../../ui/Seg';
import Switch from '../../ui/Switch';

const ORDER_TYPES = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
];

const RISK_MODES = [
  { id: 'pct', label: 'Risk %' },
  { id: 'usd', label: 'Risk $' },
  { id: 'lots', label: 'Lots' },
];

const RISK_PCT_PRESETS = [0.5, 1, 2, 5];
const LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1];
const BALANCE_PRESETS = [5000, 10000, 50000, 100000];

function fmtPrice(val, digits = 2) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return n.toFixed(Math.max(0, Math.min(6, digits)));
}

function fmtMoney(val, signed = false) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = signed && n > 0 ? '+' : n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Right-side Simulated Paper Broker Order Ticket for Strategy Lab Manual Replay.
 */
const ReplayOrderPanel = memo(function ReplayOrderPanel({
  symbolId,
  quote,
  spec,
  stats,
  draft,
  sizing,
  pickTarget,
  initialBalance,
  spreadEnabled,
  canEditSession,
  onDraftChange,
  onTogglePick,
  onDropBracket,
  onClearBracket,
  onPlaceOrder,
  onInitialBalanceChange,
  onSpreadToggle,
  onClosePanel,
}) {
  const { side, orderType, riskMode, riskValue, fixedLots, entryInput, slInput, tpInput } = draft;
  const digits = spec?.digits ?? quote?.digits ?? 2;
  const step = spec?.point > 0 ? spec.point : 10 ** -digits;
  const bid = Number(quote?.bid) || 0;
  const ask = Number(quote?.ask) || 0;
  const liveEntry = side === 'buy' ? ask : bid;
  const effectiveEntry = orderType === 'market' ? liveEntry : (Number(entryInput) || 0);

  const pendingError = useMemo(() => {
    if (orderType === 'market') return '';
    if (!effectiveEntry || effectiveEntry <= 0) return 'Enter a trigger price for pending order';
    if (orderType === 'limit' && side === 'buy' && ask > 0 && effectiveEntry >= ask) {
      return `Buy Limit must be below ${fmtPrice(ask, digits)}`;
    }
    if (orderType === 'limit' && side === 'sell' && bid > 0 && effectiveEntry <= bid) {
      return `Sell Limit must be above ${fmtPrice(bid, digits)}`;
    }
    if (orderType === 'stop' && side === 'buy' && ask > 0 && effectiveEntry <= ask) {
      return `Buy Stop must be above ${fmtPrice(ask, digits)}`;
    }
    if (orderType === 'stop' && side === 'sell' && bid > 0 && effectiveEntry >= bid) {
      return `Sell Stop must be below ${fmtPrice(bid, digits)}`;
    }
    return '';
  }, [orderType, side, effectiveEntry, bid, ask, digits]);

  function switchOrderType(nextType) {
    if (nextType === orderType) return;
    if (nextType === 'market') {
      onDraftChange({ orderType: 'market', entryInput: '' });
      return;
    }
    const ref = side === 'buy' ? ask : bid;
    if (ref > 0) {
      const offset = Math.max(step * 40, ref * 0.0012);
      const below = (nextType === 'limit' && side === 'buy') || (nextType === 'stop' && side === 'sell');
      const raw = below ? ref - offset : ref + offset;
      const snapped = (Math.round(raw / step) * step).toFixed(digits);
      onDraftChange({ orderType: nextType, entryInput: snapped });
    } else {
      onDraftChange({ orderType: nextType });
    }
  }

  function switchSide(nextSide) {
    if (nextSide === side) return;
    if (orderType !== 'market') {
      const ref = nextSide === 'buy' ? ask : bid;
      if (ref > 0) {
        const offset = Math.max(step * 40, ref * 0.0012);
        const below = (orderType === 'limit' && nextSide === 'buy') || (orderType === 'stop' && nextSide === 'sell');
        const raw = below ? ref - offset : ref + offset;
        const snapped = (Math.round(raw / step) * step).toFixed(digits);
        onDraftChange({ side: nextSide, entryInput: snapped, slInput: '', tpInput: '' });
        return;
      }
    }
    onDraftChange({ side: nextSide, slInput: '', tpInput: '' });
  }

  const canSubmit = Boolean(
    quote
    && sizing.lots > 0
    && !pendingError
    && (!slInput || sizing.slValid)
    && (!tpInput || sizing.tpValid),
  );

  function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    onPlaceOrder({
      side,
      orderType,
      volume: sizing.lots,
      entryPrice: orderType === 'market' ? liveEntry : Number(entryInput),
      sl: Number(slInput) || 0,
      tp: Number(tpInput) || 0,
    });
  }

  const ctaLabel = orderType === 'market'
    ? `${side === 'buy' ? 'Buy' : 'Sell'} ${sizing.lots > 0 ? sizing.lots.toFixed(2) : '—'} @ ${fmtPrice(liveEntry, digits)}`
    : `${side === 'buy' ? 'Buy' : 'Sell'} ${orderType === 'limit' ? 'Limit' : 'Stop'} @ ${fmtPrice(effectiveEntry, digits)}`;

  return (
    <aside className="rp-ticket v2-glass" aria-label="Simulated paper order ticket">
      <div className="rp-ticket__head">
        <div>
          <span className="rp-ticket__eyebrow">Paper Execution</span>
          <h2 className="rp-ticket__sym">{symbolId}</h2>
        </div>
        <div className="rp-ticket__price">
          <span className="rp-num">{fmtPrice(quote?.mid, digits)}</span>
          {spreadEnabled && quote?.spread > 0 ? (
            <small className="rp-ticket__spread">Spread {quote.spread.toFixed(digits)}</small>
          ) : null}
        </div>
        {onClosePanel ? (
          <button
            type="button"
            className="rp-iconbtn"
            aria-label="Hide order panel"
            onClick={onClosePanel}
          >
            <LuX aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <form className="rp-ticket__form" onSubmit={handleSubmit}>
        <div className="rp-side" role="group" aria-label="Order direction">
          <button
            type="button"
            className={`rp-side__btn rp-side__btn--buy${side === 'buy' ? ' is-active' : ''}`}
            aria-pressed={side === 'buy'}
            onClick={() => switchSide('buy')}
          >
            <span>Buy</span>
            <strong className="rp-num">{fmtPrice(ask, digits)}</strong>
          </button>
          <button
            type="button"
            className={`rp-side__btn rp-side__btn--sell${side === 'sell' ? ' is-active' : ''}`}
            aria-pressed={side === 'sell'}
            onClick={() => switchSide('sell')}
          >
            <span>Sell</span>
            <strong className="rp-num">{fmtPrice(bid, digits)}</strong>
          </button>
        </div>

        <Seg
          label="Order type"
          options={ORDER_TYPES}
          value={orderType}
          onChange={switchOrderType}
        />

        {orderType !== 'market' ? (
          <div className="rp-field">
            <div className="rp-field__label">
              <label htmlFor="rp-entry-input">Trigger price</label>
              <button
                type="button"
                className={`rp-pickbtn${pickTarget?.kind === 'draft_entry' ? ' is-active' : ''}`}
                onClick={() => onTogglePick('draft_entry')}
                title="Click on chart to pick trigger price"
              >
                <LuCrosshair aria-hidden="true" />
                Pick
              </button>
            </div>
            <Input
              id="rp-entry-input"
              type="number"
              inputMode="decimal"
              step={step}
              value={entryInput}
              placeholder={fmtPrice(liveEntry, digits)}
              onChange={(e) => onDraftChange({ entryInput: e.target.value })}
            />
          </div>
        ) : null}

        <div className="rp-field">
          <div className="rp-field__label">
            <span>Position sizing</span>
            <span className="rp-field__hint rp-num">
              {sizing.lots > 0 ? `${sizing.lots.toFixed(2)} lots` : 'Set SL'}
            </span>
          </div>
          <Seg
            label="Sizing mode"
            options={RISK_MODES}
            value={riskMode}
            onChange={(m) => onDraftChange({ riskMode: m })}
          />
          {riskMode === 'lots' ? (
            <>
              <Input
                aria-label="Lot size"
                type="number"
                inputMode="decimal"
                min={spec?.volume_min ?? 0.01}
                max={spec?.volume_max ?? 100}
                step={spec?.volume_step ?? 0.01}
                value={fixedLots}
                onChange={(e) => onDraftChange({ fixedLots: e.target.value })}
              />
              <div className="rp-chips">
                {LOT_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`rp-chip${Number(fixedLots) === v ? ' is-active' : ''}`}
                    onClick={() => onDraftChange({ fixedLots: String(v) })}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <Input
                aria-label={riskMode === 'pct' ? 'Risk percentage of equity' : 'Risk amount in USD'}
                type="number"
                inputMode="decimal"
                min="0.1"
                step={riskMode === 'pct' ? '0.25' : '10'}
                value={riskValue}
                onChange={(e) => onDraftChange({ riskValue: e.target.value })}
              />
              {riskMode === 'pct' ? (
                <div className="rp-chips">
                  {RISK_PCT_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`rp-chip${Number(riskValue) === v ? ' is-active' : ''}`}
                      onClick={() => onDraftChange({ riskValue: String(v) })}
                    >
                      {v}%
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="rp-brackets">
          <div className="rp-brackets__head">
            <span>Stop Loss &amp; Take Profit</span>
            <div className="rp-brackets__acts">
              <button
                type="button"
                className="rp-linkbtn"
                onClick={onDropBracket}
                disabled={!quote}
                title="Place draggable 1:2 SL/TP bracket on chart"
              >
                1:2 on chart
              </button>
              {(slInput || tpInput) ? (
                <button type="button" className="rp-linkbtn" onClick={onClearBracket}>
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="rp-brackets__grid">
            <div className="rp-field">
              <div className="rp-field__label">
                <label htmlFor="rp-sl-input">SL</label>
                <button
                  type="button"
                  className={`rp-pickbtn${pickTarget?.kind === 'draft_sl' ? ' is-active' : ''}`}
                  onClick={() => onTogglePick('draft_sl')}
                >
                  <LuCrosshair aria-hidden="true" />
                  Chart
                </button>
              </div>
              <Input
                id="rp-sl-input"
                type="number"
                inputMode="decimal"
                step={step}
                value={slInput}
                placeholder="Optional"
                onChange={(e) => onDraftChange({ slInput: e.target.value })}
              />
            </div>

            <div className="rp-field">
              <div className="rp-field__label">
                <label htmlFor="rp-tp-input">TP</label>
                <button
                  type="button"
                  className={`rp-pickbtn${pickTarget?.kind === 'draft_tp' ? ' is-active' : ''}`}
                  onClick={() => onTogglePick('draft_tp')}
                >
                  <LuCrosshair aria-hidden="true" />
                  Chart
                </button>
              </div>
              <Input
                id="rp-tp-input"
                type="number"
                inputMode="decimal"
                step={step}
                value={tpInput}
                placeholder="Optional"
                onChange={(e) => onDraftChange({ tpInput: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="rp-calc" aria-label="Order risk summary">
          <div>
            <span>Risk</span>
            <strong className="rp-num" data-tone={sizing.riskUsd ? 'bad' : undefined}>
              {sizing.riskUsd != null ? `-$${sizing.riskUsd.toFixed(2)} (${sizing.riskPct ?? 0}%)` : '—'}
            </strong>
          </div>
          <div>
            <span>Reward</span>
            <strong className="rp-num" data-tone={sizing.rewardUsd ? 'good' : undefined}>
              {sizing.rewardUsd != null ? `+$${sizing.rewardUsd.toFixed(2)}` : '—'}
            </strong>
          </div>
          <div>
            <span>R:R</span>
            <strong className="rp-num">{sizing.rr != null ? `1 : ${sizing.rr.toFixed(2)}` : '—'}</strong>
          </div>
        </div>

        {pendingError || sizing.warning ? (
          <p className="rp-ticket__warn" role="alert">{pendingError || sizing.warning}</p>
        ) : null}

        <button
          type="submit"
          className={`rp-submit rp-submit--${side}`}
          disabled={!canSubmit}
        >
          {ctaLabel}
        </button>
      </form>

      <div className="rp-acct">
        <div className="rp-acct__head">
          <LuSlidersHorizontal aria-hidden="true" />
          <span>Simulation Account</span>
          <strong className="rp-num">{fmtMoney(stats.equity)}</strong>
        </div>

        <div className="rp-acct__row">
          <label htmlFor="rp-balance-input">Starting balance</label>
          <div className="rp-acct__bal">
            <Input
              id="rp-balance-input"
              type="number"
              min="100"
              step="1000"
              value={initialBalance}
              disabled={!canEditSession}
              title={canEditSession ? 'Initial paper balance' : 'Reset session to change starting balance'}
              onChange={(e) => onInitialBalanceChange(Number(e.target.value) || 10000)}
            />
          </div>
        </div>

        {canEditSession ? (
          <div className="rp-chips">
            {BALANCE_PRESETS.map((b) => (
              <button
                key={b}
                type="button"
                className={`rp-chip${Number(initialBalance) === b ? ' is-active' : ''}`}
                onClick={() => onInitialBalanceChange(b)}
              >
                ${b >= 1000 ? `${b / 1000}k` : b}
              </button>
            ))}
          </div>
        ) : null}

        <div className="rp-acct__row">
          <span>Simulated broker spread</span>
          <Switch
            checked={spreadEnabled}
            onChange={onSpreadToggle}
            label="Simulated broker spread"
          />
        </div>
      </div>
    </aside>
  );
});

export default ReplayOrderPanel;
