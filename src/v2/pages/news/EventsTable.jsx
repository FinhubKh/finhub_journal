import { useId } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatEventTime,
  impactLabel,
  isTimed,
  predictionBiasInfo,
  predictionBiasText,
  predictionConsensusDisplay,
} from '../../../lib/economicCalendar';
import { V2_DASHBOARD } from '../../shell/nav';
import CurrencyFlag from './CurrencyFlag';
import GoldDirection from './GoldDirection';

const AI_COLUMN = 'AI forecast';
const GOLD_COLUMN = 'Gold direction';

// In line: "≈ consensus" (no repeated number). Above / below: the AI number with ↑ / ↓ against
// consensus. The violet (bullish/bearish) or grey (neutral) outline still carries the bias.
function PredictionCell({ event, onInspect }) {
  const display = predictionConsensusDisplay(event);
  if (!display) {
    return (
      <td className="nw-num nw-pred-cell" data-label={AI_COLUMN}>
        <span className="nw-pred-empty">—</span>
      </td>
    );
  }

  const bias = predictionBiasInfo(event.prediction_bias);
  const biasText = predictionBiasText(event.currency, event.prediction_bias);
  return (
    <td className="nw-num nw-pred-cell" data-label={AI_COLUMN}>
      <button
        type="button"
        className="nw-pred"
        data-bias={event.prediction_bias || 'neutral'}
        data-directional={bias.directional || undefined}
        data-vs={display.vs || undefined}
        title={`AI-generated estimate · ${display.text} · ${biasText}`}
        onClick={() => onInspect(event)}
        aria-label={`AI-generated estimate for ${event.currency} ${event.title}: ${display.aria}, ${biasText}. Open reasoning`}
      >
        {display.symbol ? <span className="nw-pred__vs" aria-hidden="true">{display.symbol}</span> : null}
        <span className={display.vs === 'in_line' ? 'nw-pred__inline' : 'nw-pred__val'}>{display.compact}</span>
      </button>
    </td>
  );
}

function EventRow({ event, isNext, timeZone, onInspect }) {
  return (
    <tr className="nw-row" data-next={isNext ? 'true' : undefined}>
      <td className="nw-time">
        {formatEventTime(event, timeZone)}
        {isNext ? <span className="nw-next">Next</span> : null}
      </td>
      <td className="nw-impact-cell">
        <span className="nw-impact" data-impact={event.impact}>
          <span className="nw-swatch" data-impact={event.impact} aria-hidden="true" />
          {impactLabel(event.impact)}
        </span>
      </td>
      <td className="nw-cur-cell"><CurrencyFlag currency={event.currency} /></td>
      <td className="nw-event">{event.title}</td>
      <td className={`nw-num${event.actual ? ' nw-num--actual' : ''}`} data-label="Actual">
        {event.actual ?? '—'}
        {event.actual && event.actual_source === 'next_release' ? (
          // Visible marker + text for keyboard, touch and screen-reader users (a title tooltip is mouse-only).
          <>
            <span className="nw-filled" aria-hidden="true" title="From the next release (its &quot;previous&quot; figure)">*</span>
            <span className="sr-only"> (from the next release)</span>
          </>
        ) : null}
      </td>
      <td className="nw-num" data-label="Forecast">{event.forecast ?? '—'}</td>
      <td className="nw-num" data-label="Previous">{event.previous ?? '—'}</td>
      <PredictionCell event={event} onInspect={onInspect} />
      <td className="nw-num nw-pred-cell nw-gold-cell" data-label={GOLD_COLUMN}>
        <GoldDirection event={event} />
      </td>
    </tr>
  );
}

/**
 * One table, a tbody per local day. `nextAt` (ISO time of the next upcoming event) outlines
 * every timed event at that moment, e.g. NFP, Unemployment Rate and Earnings released together.
 */
export default function EventsTable({ days, nextAt, timeZone, zone }) {
  const navigate = useNavigate();
  const captionId = useId();

  return (
    <div className="v2-glass nw-card">
      <div className="nw-table-wrap" role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className="nw-table">
          <caption id={captionId} className="sr-only">{`Economic events, times in ${zone}`}</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Impact</th>
              <th scope="col">Currency</th>
              <th scope="col">Event</th>
              <th scope="col" className="nw-num">Actual</th>
              <th scope="col" className="nw-num">Forecast</th>
              <th scope="col" className="nw-num">Previous</th>
              <th scope="col" className="nw-num">{AI_COLUMN}</th>
              <th scope="col" className="nw-num" title="Expected XAU/USD direction based on the AI forecast">{GOLD_COLUMN}</th>
            </tr>
          </thead>
          {days.map((day) => (
            <tbody key={day.key}>
              <tr className="nw-day">
                <th scope="colgroup" colSpan={9}>{day.label}</th>
              </tr>
              {day.events.map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  isNext={nextAt !== null && isTimed(event) && event.starts_at === nextAt}
                  timeZone={timeZone}
                  onInspect={(evt) => navigate(
                    `${V2_DASHBOARD}/economic-calendar/${encodeURIComponent(evt.id)}`,
                    { state: { fromCalendar: true } },
                  )}
                />
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}