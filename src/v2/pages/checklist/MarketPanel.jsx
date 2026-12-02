import { useEffect, useState } from 'react';
import {
  LuMaximize2,
  LuMinimize2,
  LuMinus,
  LuMoveDiagonal,
  LuMousePointer2,
  LuSquare,
  LuTrash2,
  LuX,
} from 'react-icons/lu';
import { useMarketChart } from '../../../hooks/useMarketChart';
import { MARKET_SYMBOLS } from '../../../lib/checklistView';
import { CHART_INTERVALS } from '../../../lib/marketCandles';
import { IconButton } from '../../ui/IconButton';
import Seg from '../../ui/Seg';

const SYMBOL_OPTIONS = MARKET_SYMBOLS.map((s) => ({ id: s.id, label: s.label }));
const INTERVAL_OPTIONS = CHART_INTERVALS.map((i) => ({ id: i.id, label: i.label }));

function FibIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 13h12M3 10h10M4 7h8M5 4h6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ChannelIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 11 L14 3 M2 14 L14 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function RayIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 12 L12 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="4" r="1.5" fill="currentColor" />
    </svg>
  );
}

const DRAW_TOOLS = [
  { id: 'segment', label: 'Trend line', Icon: LuMoveDiagonal },
  { id: 'horizontalStraightLine', label: 'Horizontal line', Icon: LuMinus },
  { id: 'rayLine', label: 'Ray', Icon: RayIcon },
  { id: 'fibonacciLine', label: 'Fibonacci', Icon: FibIcon },
  { id: 'rect', label: 'Rectangle', Icon: LuSquare },
  { id: 'parallelStraightLine', label: 'Channel', Icon: ChannelIcon },
];

/** KLineChart with drawing tools; drawings persist in localStorage. Optional `onHide` for embed layouts. */
export default function MarketPanel({ onHide }) {
  const chart = useMarketChart();
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (!full) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setFull(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [full]);

  useEffect(() => {
    const id = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    return () => window.clearTimeout(id);
  }, [full]);

  return (
    <section className="v2-glass ck-market" data-full={full || undefined} aria-label="Market chart">
      <div className="ck-market__bar">
        <Seg label="Symbol" options={SYMBOL_OPTIONS} value={chart.symbolId} onChange={chart.setSymbolId} />
        <Seg label="Interval" options={INTERVAL_OPTIONS} value={chart.intervalId} onChange={chart.setIntervalId} />
        <div className="ck-market__actions">
          <IconButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => setFull((v) => !v)}>
            {full ? <LuMinimize2 aria-hidden="true" /> : <LuMaximize2 aria-hidden="true" />}
          </IconButton>
          {!full && onHide ? (
            <IconButton label="Hide market" onClick={onHide}>
              <LuX aria-hidden="true" />
            </IconButton>
          ) : null}
        </div>
      </div>

      <div className="ck-market__body">
        <div className="ck-market__rail" role="toolbar" aria-label="Drawing tools">
          <button
            type="button"
            className="ck-tool"
            title="Cursor"
            aria-label="Cursor"
            aria-pressed={!chart.activeTool}
            onClick={chart.cancelDrawing}
          >
            <LuMousePointer2 aria-hidden="true" />
          </button>
          {DRAW_TOOLS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="ck-tool"
              title={label}
              aria-label={label}
              aria-pressed={chart.activeTool === id}
              onClick={() => chart.startDrawing(id)}
            >
              <Icon aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            className="ck-tool ck-tool--danger"
            title="Clear drawings"
            aria-label="Clear drawings"
            onClick={() => chart.clearAllDrawings()}
          >
            <LuTrash2 aria-hidden="true" />
          </button>
        </div>

        {chart.error ? (
          <div className="ck-market__error" role="alert">{chart.error}</div>
        ) : (
          <div className="ck-market__stage">
            {chart.loading ? <p className="ck-market__loading">Loading candles…</p> : null}
            <div ref={chart.hostRef} className="ck-market__host" />
          </div>
        )}
      </div>
    </section>
  );
}