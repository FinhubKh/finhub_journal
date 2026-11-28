import { useId, useState } from 'react';
import {
  formatEventTime,
  formatEventWhen,
  impactLabel,
  isTimed,
  predictionBiasInfo,
  predictionConfidenceLabel,
} from '../../../lib/economicCalendar';
import Badge from '../../ui/Badge';
import Modal from '../../ui/Modal';

function PredictionCell({ event, onInspect }) {
  if (!event.prediction) {
    return (
      <td className="nw-num nw-pred-cell" data-label="Prediction">
        <span className="nw-pred-empty">—</span>
      </td>
    );
  }

  const bias = predictionBiasInfo(event.prediction_bias);
  return (
    <td className="nw-num nw-pred-cell" data-label="Prediction">
      <button
        type="button"
        className="nw-pred"
        data-bias={event.prediction_bias || 'neutral'}
        onClick={() => onInspect(event)}
        aria-label={`Finhub Intelligent prediction for ${event.currency} ${event.title}: ${event.prediction}, ${bias.label}. Open reasoning`}
      >
        <span className="nw-pred__val">{event.prediction}</span>
        <span className="nw-pred__bias" aria-hidden="true">{bias.symbol}</span>
      </button>
    </td>
  );
}

function PredictionModal({ event, timeZone, onClose }) {
  if (!event) return null;
  const bias = predictionBiasInfo(event.prediction_bias);
  const confidence = predictionConfidenceLabel(event.prediction_confidence);
  const predictedWhen = event.predicted_at
    ? new Date(event.predicted_at).toLocaleString('en-GB', {
        timeZone,
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <Modal open onClose={onClose} title={event.title}>
      <div className="nw-pred-modal">
        <div className="nw-pred-modal__meta">
          <Badge tone="accent">{event.currency}</Badge>
          <Badge>{impactLabel(event.impact)}</Badge>
          <span className="nw-pred-modal__when">{formatEventWhen(event, timeZone)}</span>
        </div>

        <dl className="nw-pred-grid">
          <div className="nw-pred-stat nw-pred-stat--ai">
            <dt>Finhub Intelligent</dt>
            <dd className="num">
              <span>{event.prediction}</span>
              <span className="nw-pred-tag" data-bias={event.prediction_bias || 'neutral'}>
                {`${bias.symbol} ${bias.label}`}
              </span>
            </dd>
          </div>
          <div className="nw-pred-stat">
            <dt>Forecast</dt>
            <dd className="num">{event.forecast ?? '—'}</dd>
          </div>
          <div className="nw-pred-stat">
            <dt>Previous</dt>
            <dd className="num">{event.previous ?? '—'}</dd>
          </div>
          <div className="nw-pred-stat">
            <dt>Actual</dt>
            <dd className="num">{event.actual ?? '—'}</dd>
          </div>
        </dl>

        {event.prediction_rationale ? (
          <div className="nw-pred-rationale">
            <p className="nw-pred-rationale__label">
              <span>Finhub Intelligent reasoning</span>
              {confidence ? <span>{`Confidence: ${confidence}`}</span> : null}
            </p>
            <p className="nw-pred-rationale__text">{event.prediction_rationale}</p>
          </div>
        ) : null}

        <p className="nw-pred-modal__foot">
          {[
            'Finhub Intelligent',
            predictedWhen ? `Predicted ${predictedWhen}` : null,
            'Based on available sources · Outcomes carry risk, not financial advice.',
          ].filter(Boolean).join(' · ')}
        </p>
      </div>
    </Modal>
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
        <span className="nw-impact">
          <span className="nw-swatch" data-impact={event.impact} aria-hidden="true" />
          {impactLabel(event.impact)}
        </span>
      </td>
      <td className="nw-cur-cell">{event.currency}</td>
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
    </tr>
  );
}

/**
 * One table, a tbody per local day. `nextAt` (ISO time of the next upcoming event) outlines
 * every timed event at that moment, e.g. NFP, Unemployment Rate and Earnings released together.
 */
export default function EventsTable({ days, nextAt, timeZone, zone }) {
  const [inspectEvent, setInspectEvent] = useState(null);
  const captionId = useId();

  return (
    <>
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
                <th scope="col" className="nw-num">Prediction</th>
              </tr>
            </thead>
            {days.map((day) => (
              <tbody key={day.key}>
                <tr className="nw-day">
                  <th scope="colgroup" colSpan={8}>{day.label}</th>
                </tr>
                {day.events.map((event) => (
                  <EventRow
                    key={event.id}
                    event={event}
                    isNext={nextAt !== null && isTimed(event) && event.starts_at === nextAt}
                    timeZone={timeZone}
                    onInspect={setInspectEvent}
                  />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </div>
      <PredictionModal event={inspectEvent} timeZone={timeZone} onClose={() => setInspectEvent(null)} />
    </>
  );
}
