import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMacroIndicators } from '../../../hooks/useMacroIndicators';
import { MACRO_CURRENCIES, buildMacroCards } from '../../../lib/macro';
import { Button } from '../../ui/Button';
import Seg from '../../ui/Seg';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import CurrencyCard from './CurrencyCard';
import HistoryModal from './HistoryModal';
import PositioningPanel from './positioning/PositioningPanel';
import './macro.css';

const VIEWS = [
  { id: 'indicators', label: 'Indicators' },
  { id: 'institutional', label: 'Positioning' },
  { id: 'retail', label: 'Retail' },
  { id: 'seasonality', label: 'Seasonality' },
];

export default function MacroPage() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some((v) => v.id === params.get('view')) ? params.get('view') : 'indicators';
  const setView = (id) => setParams(id === 'indicators' ? {} : { view: id }, { replace: true });
  return (
    <>
      <div className="pos-tabs">
        <Seg options={VIEWS} value={view} onChange={setView} label="Macro view" />
      </div>
      {view === 'indicators' ? <IndicatorsView /> : <PositioningPanel view={view} />}
    </>
  );
}

function IndicatorsView() {
  const macro = useMacroIndicators();
  const cards = useMemo(() => buildMacroCards(macro.rows), [macro.rows]);
  const [target, setTarget] = useState(null);

  let body;
  if (macro.loading) {
    body = (
      <div className="mc-grid" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading the indicators</span>
        {MACRO_CURRENCIES.map((code) => <Skeleton key={code} height={300} />)}
      </div>
    );
  } else if (macro.error) {
    body = (
      <GlassCard title="Could not load the indicators" role="alert">
        <p className="v2-dim">{macro.error}</p>
        <Button className="mc-retry" onClick={macro.retry}>Retry</Button>
      </GlassCard>
    );
  } else if (macro.rows.length === 0) {
    body = (
      <GlassCard className="mc-empty">
        <p className="mc-empty__title">Indicators load once a day; check back soon</p>
      </GlassCard>
    );
  } else {
    body = (
      <div className="mc-grid">
        {cards.map((card) => (
          <CurrencyCard key={card.code} card={card} onOpen={(currency, indicator) => setTarget({ currency, indicator })} />
        ))}
      </div>
    );
  }

  return (
    <>
      <header className="mc-head">
        <h2 className="mc-head__title">Key indicators</h2>
        <p className="mc-head__sub">Policy rate, inflation, growth and unemployment for the eight major currencies.</p>
      </header>

      {body}

      <p className="mc-attrib">
        Data: FRED, Federal Reserve Bank of St. Louis; policy rates: BIS (Bank for International Settlements). Values
        marked “calendar” come from Forex Factory release figures.
      </p>

      <HistoryModal target={target} rows={macro.rows} onClose={() => setTarget(null)} />
    </>
  );
}
