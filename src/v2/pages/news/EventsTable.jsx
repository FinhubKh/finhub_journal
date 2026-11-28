import { formatEventTime, impactLabel, isTimed } from '../../../lib/economicCalendar';

function EventRow({ event, isNext, timeZone }) {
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
    </tr>
  );
}

/**
 * One table, a tbody per local day. `nextAt` (ISO time of the next upcoming event) outlines
 * every timed event at that moment, e.g. NFP, Unemployment Rate and Earnings released together.
 */
export default function EventsTable({ days, nextAt, timeZone, zone }) {
  return (
    <div className="v2-glass nw-card">
      <table className="nw-table">
        <caption className="sr-only">{`Economic events, times in ${zone}`}</caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Impact</th>
            <th scope="col">Currency</th>
            <th scope="col">Event</th>
            <th scope="col" className="nw-num">Actual</th>
            <th scope="col" className="nw-num">Forecast</th>
            <th scope="col" className="nw-num">Previous</th>
          </tr>
        </thead>
        {days.map((day) => (
          <tbody key={day.key}>
            <tr className="nw-day">
              <th scope="colgroup" colSpan={7}>{day.label}</th>
            </tr>
            {day.events.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                isNext={nextAt !== null && isTimed(event) && event.starts_at === nextAt}
                timeZone={timeZone}
              />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
