import { useEffect, useId, useMemo, useState } from 'react';
import { atrMultiples, computeAtrLotSize, contractSpecForPair } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPct } from '../../../lib/technicalAnalysis/pairs';
import GlassCard from '../../ui/GlassCard';

const BALANCE_KEY = 'finhub:v2:ta-atr-balance';
const RISK_KEY = 'finhub:v2:ta-atr-risk';

const MULTIPLE_ROLES = {
  0.5: 'Tight stop',
  1: '1× daily move',
  1.5: 'Swing stop',
  2: 'Extended target',
};

function readNum(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? String(n) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Live ATR stop-loss & target reference card with an interactive USD position-size calculator.
 * Automatically computes conservative lot/contract sizes for each ATR stop multiple.
 */
export default function AtrSizingCard({ latest, period, unit, meta, scopeDate }) {
  const [balanceStr, setBalanceStr] = useState(() => readNum(BALANCE_KEY, '10000'));
  const [riskPctStr, setRiskPctStr] = useState(() => readNum(RISK_KEY, '1'));
  const balanceId = useId();
  const riskId = useId();

  useEffect(() => {
    try {
      const b = Number(balanceStr);
      const r = Number(riskPctStr);
      if (Number.isFinite(b) && b > 0) window.localStorage.setItem(BALANCE_KEY, String(b));
      if (Number.isFinite(r) && r > 0) window.localStorage.setItem(RISK_KEY, String(r));
    } catch {
      /* storage unavailable */
    }
  }, [balanceStr, riskPctStr]);

  const levels = useMemo(
    () => (latest ? atrMultiples(latest.atr, latest.close) : []),
    [latest],
  );
  const spec = useMemo(
    () => (latest ? contractSpecForPair(meta, latest.close) : null),
    [meta, latest],
  );

  if (levels.length === 0) return null;

  const balance = Number(balanceStr);
  const riskPct = Number(riskPctStr);
  const riskUsd = Number.isFinite(balance) && balance > 0 && Number.isFinite(riskPct) && riskPct > 0
    ? (balance * riskPct) / 100
    : null;
  const riskUsdText = riskUsd != null
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: riskUsd >= 100 ? 0 : 2 }).format(riskUsd)
    : null;

  return (
    <GlassCard
      title="Stop & position sizing"
      data-guide="sizing"
      actions={(
        <span className="ta-card-meta">
          ATR({period}){spec ? ` · ${spec.spec}` : scopeDate ? ` · ${scopeDate}` : ''}
        </span>
      )}
    >
      {spec ? (
        <div className="ta-calc">
          <div className="ta-calc__field">
            <label htmlFor={balanceId} className="ta-calc__lbl">Account ($)</label>
            <input
              id={balanceId}
              type="number"
              inputMode="decimal"
              min="1"
              step="100"
              className="ta-calc__input ta-num"
              value={balanceStr}
              onChange={(e) => setBalanceStr(e.target.value)}
            />
          </div>
          <div className="ta-calc__field ta-calc__field--sm">
            <label htmlFor={riskId} className="ta-calc__lbl">Risk (%)</label>
            <input
              id={riskId}
              type="number"
              inputMode="decimal"
              min="0.1"
              max="25"
              step="0.25"
              className="ta-calc__input ta-num"
              value={riskPctStr}
              onChange={(e) => setRiskPctStr(e.target.value)}
            />
          </div>
          <div className="ta-calc__risk">
            <span className="ta-calc__lbl">Risk / trade</span>
            <span className="ta-calc__usd ta-num">{riskUsdText || '—'}</span>
          </div>
        </div>
      ) : (
        <p className="ta-calc__note">
          Lot calculator supports USD-quoted/USD-base FX, Metals, US Indices, and Crypto.
        </p>
      )}

      <div className="ta-sizing" role="list" aria-label={`ATR(${period}) stop distances and position sizes`}>
        {levels.map((m) => {
          const lot = spec && riskUsd != null
            ? computeAtrLotSize({ riskUsd, stopDistance: m.value, meta, price: latest.close })
            : null;
          return (
            <div className="ta-sizing__row" key={m.mult} role="listitem">
              <div className="ta-sizing__left">
                <span className="ta-sizing__mult ta-num">{m.label}</span>
                <span className="ta-sizing__role">{MULTIPLE_ROLES[m.mult] || ''}</span>
              </div>
              <div className="ta-sizing__right ta-num">
                <span className="ta-sizing__val">
                  {formatAtrValue(m.value, { unit, meta, pctValue: m.pct })}
                </span>
                {lot ? (
                  <span className="ta-sizing__lot" title={`Exact: ${lot.raw.toFixed(3)} ${lot.unit} (floored conservatively)`}>
                    {lot.size.toFixed(lot.decimals)} {lot.unit}
                  </span>
                ) : unit !== 'pct' && m.pct != null ? (
                  <span className="ta-sizing__pct">{formatPct(m.pct)}</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
