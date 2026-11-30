import { useState } from 'react';
import { LuChartCandlestick, LuPlus } from 'react-icons/lu';
import { useStoredFlag } from '../../../hooks/useStoredFlag';
import { Button } from '../../ui/Button';
import ChecklistPanel from './ChecklistPanel';
import MarketPanel from './MarketPanel';
import StepModal from './StepModal';
import './checklist.css';

export default function ChecklistPage() {
  const [marketVisible, setMarketVisible] = useStoredFlag('finhub_checklist_market_visible', true);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <header className="ck-head">
        <div>
          <h2 className="ck-head__title">Checklist</h2>
          <p className="ck-head__sub">Terminal-style pre-trade checks before every session.</p>
        </div>
        <div className="ck-head__actions">
          {!marketVisible ? (
            <Button onClick={() => setMarketVisible(true)}>
              <LuChartCandlestick aria-hidden="true" />
              Show market
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => setAdding(true)}>
            <LuPlus aria-hidden="true" />
            Add step
          </Button>
        </div>
      </header>

      <div className="ck-layout" data-market={marketVisible ? 'on' : 'off'}>
        {marketVisible ? <MarketPanel onHide={() => setMarketVisible(false)} /> : null}
        <ChecklistPanel />
      </div>

      <StepModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
