import { predictionGoldDirection } from '../../../lib/economicCalendar';

/** Expected gold (XAU/USD) direction implied by an event's AI forecast. */
export default function GoldDirection({ event }) {
  const gold = predictionGoldDirection(event);
  if (!gold) return <span className="nw-pred-empty">—</span>;
  return (
    <span className="nw-gold" data-direction={gold.direction} title={gold.reason}>
      <span aria-hidden="true">{gold.symbol}</span>
      {gold.label}
      <span className="sr-only">{` for gold. ${gold.reason}`}</span>
    </span>
  );
}
