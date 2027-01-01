import { useNavigate } from 'react-router-dom';
import { LuChartLine } from 'react-icons/lu';
import { isChartSymbol } from '../../../lib/chart/markets';
import { ATR_REGIMES, atrMultiples } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPct, formatPips, formatPrice } from '../../../lib/technicalAnalysis/pairs';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Modal from '../../ui/Modal';
import StatGrid from '../../ui/StatGrid';

const REGIME_BADGE_TONE = {
  low: 'neutral',
  normal: 'accent',
  high: 'warn',
  extreme: 'bad',
};

export default function AtrDayModal({ row, period, unit, meta, onClose }) {
  const navigate = useNavigate();
  const open = Boolean(row);

  if (!open) return <Modal open={false} onClose={onClose} title="" />;

  const titleDate = new Date(`${row.date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const regime = ATR_REGIMES[row.regime] || { label: 'Normal', range: '' };
  const pctRank = Number.isFinite(row.percentile) ? `${Math.round(row.percentile)}th percentile` : null;

  const atrPrimary = formatAtrValue(row.atr, { unit, meta, pctValue: row.atrPct });
  const atrSubParts = [];
  if (unit !== 'price') atrSubParts.push(formatPrice(row.atr, meta));
  if (unit !== 'pips' && meta?.supportsPips) atrSubParts.push(formatPips(row.atr, meta));
  if (unit !== 'pct') atrSubParts.push(`${formatPct(row.atrPct)} of close`);

  const trPrimary = formatAtrValue(row.trueRange, { unit, meta, pctValue: row.trPct });
  const trRatio = Number.isFinite(row.expansion) ? `${Math.round(row.expansion * 100)}% of ATR(${period})` : undefined;

  const rangePrimary = formatAtrValue(row.range, { unit, meta, pctValue: row.rangePct });
  const rangeRatio = Number.isFinite(row.rangeRatio) ? `${Math.round(row.rangeRatio * 100)}% of ATR(${period})` : undefined;

  const changeTone = row.change > 0 ? 'good' : row.change < 0 ? 'bad' : 'neutral';
  const changeSign = row.change > 0 ? '+' : row.change < 0 ? '−' : '';
  const changeValue = `${changeSign}${formatPrice(Math.abs(row.change), meta)}`;

  const multiples = atrMultiples(row.atr, row.close);
  const terminalSym = meta?.chartSymbolId || meta?.id;
  const canOpenTerminal = Boolean(terminalSym && isChartSymbol(terminalSym));

  const stats = [
    {
      label: `Daily ATR(${period})`,
      value: atrPrimary,
      hint: atrSubParts.join(' · '),
    },
    {
      label: 'True Range (TR)',
      value: trPrimary,
      hint: trRatio,
    },
    {
      label: 'Daily Range (H − L)',
      value: rangePrimary,
      hint: rangeRatio,
    },
    {
      label: 'Session Change',
      value: changeValue,
      hint: formatPct(row.changePct, { signed: true }),
      tone: changeTone,
    },
  ];

  const ohlc = [
    { label: 'Open', value: formatPrice(row.open, meta) },
    { label: 'High', value: formatPrice(row.high, meta) },
    { label: 'Low', value: formatPrice(row.low, meta) },
    { label: 'Close', value: formatPrice(row.close, meta) },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${meta?.label || ''} · ${titleDate}`}
      size="md"
      footer={(
        <>
          {canOpenTerminal ? (
            <Button
              variant="ghost"
              onClick={() => {
                onClose();
                navigate(`${V2_DASHBOARD}/charts?symbol=${encodeURIComponent(terminalSym)}&tf=1D`);
              }}
            >
              <LuChartLine aria-hidden="true" />
              Open Daily Chart
            </Button>
          ) : null}
          <Button variant="primary" onClick={onClose}>Done</Button>
        </>
      )}
    >
      <div className="ta-day-modal">
        <div className="ta-day-modal__meta">
          <Badge tone={REGIME_BADGE_TONE[row.regime] || 'neutral'}>
            {regime.label} volatility
          </Badge>
          {pctRank ? <span className="ta-day-modal__pct">{pctRank} (5Y history)</span> : null}
        </div>

        <StatGrid items={stats} />

        <div className="ta-day-modal__sec">
          <h3 className="ta-day-modal__sec-title">Daily OHLC</h3>
          <dl className="ta-ohlc">
            {ohlc.map((item) => (
              <div key={item.label} className="ta-ohlc__cell">
                <dt>{item.label}</dt>
                <dd className="ta-num">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {multiples.length > 0 ? (
          <div className="ta-day-modal__sec">
            <h3 className="ta-day-modal__sec-title">ATR Stop &amp; Target Multiples</h3>
            <div className="ta-mults">
              {multiples.map((m) => (
                <div key={m.mult} className="ta-mult">
                  <span className="ta-mult__lbl">{m.label}</span>
                  <span className="ta-mult__val ta-num">
                    {formatAtrValue(m.value, { unit, meta, pctValue: m.pct })}
                  </span>
                  {unit !== 'pct' && m.pct != null ? (
                    <span className="ta-mult__pct ta-num">{formatPct(m.pct)}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
