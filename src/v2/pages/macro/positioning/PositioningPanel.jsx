import { useState } from 'react';
import { DEFAULT_MARKET } from '../../../../lib/positioning/markets';
import InstitutionalTab from './InstitutionalTab';
import RetailTab from './RetailTab';
import SeasonalityTab from './SeasonalityTab';
import { MarketSelect } from './shared';
import './positioning.css';

const MARKET_KEY = 'finhub:v2:positioning-market';

function readMarket() {
  try {
    return localStorage.getItem(MARKET_KEY) || DEFAULT_MARKET;
  } catch {
    return DEFAULT_MARKET;
  }
}

/** Positioning, Retail and Seasonality share one market picker. `view`: 'institutional' | 'retail' | 'seasonality'. */
export default function PositioningPanel({ view }) {
  const [market, setMarket] = useState(readMarket);
  const choose = (id) => {
    setMarket(id);
    try {
      localStorage.setItem(MARKET_KEY, id);
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  };
  const Tab = view === 'retail' ? RetailTab : view === 'seasonality' ? SeasonalityTab : InstitutionalTab;
  return (
    <div className="pos-stack">
      <div className="pos-picker"><MarketSelect value={market} onChange={choose} /></div>
      <Tab key={market} market={market} />
    </div>
  );
}
