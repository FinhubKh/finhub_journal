import { useEffect, useState } from 'react';
import { LuMaximize2, LuMinimize2, LuX } from 'react-icons/lu';
import { useMarketChart } from '../../../hooks/useMarketChart';
import { MARKET_SYMBOLS } from '../../../lib/checklistView';
import { IconButton } from '../../ui/IconButton';
import Seg from '../../ui/Seg';

const OPTIONS = MARKET_SYMBOLS.map((s) => ({ id: s.id, label: s.label }));

/** TradingView chart with a symbol switch and fullscreen. Optional `onHide` for embed layouts. */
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

  // Let TradingView's autosize pick up the new bounds.
  useEffect(() => {
    const id = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    return () => window.clearTimeout(id);
  }, [full]);

  return (
    <section className="v2-glass ck-market" data-full={full || undefined} aria-label="Market chart">
      <div className="ck-market__bar">
        <span className="ck-market__label">Market</span>
        <Seg label="Symbol" options={OPTIONS} value={chart.symbolId} onChange={chart.setSymbolId} />
        <IconButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => setFull((v) => !v)}>
          {full ? <LuMinimize2 aria-hidden="true" /> : <LuMaximize2 aria-hidden="true" />}
        </IconButton>
        {!full && onHide ? (
          <IconButton label="Hide market" onClick={onHide}>
            <LuX aria-hidden="true" />
          </IconButton>
        ) : null}
      </div>
      {chart.error
        ? <div className="ck-market__error">{chart.error}</div>
        : <div ref={chart.hostRef} className="ck-market__host" />}
    </section>
  );
}
