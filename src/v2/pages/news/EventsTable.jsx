import { formatEventTime, impactLabel } from '../../../lib/economicCalendar';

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
      <td
        className={`nw-num${event.actual ? ' nw-num--actual' : ''}`}
        data-label="Actual"
        title={event.actual_source === 'next_release' ? 'From the next release (its "previous" figure)' : undefined}
      >
        {event.actual ?? '—'}
      </td>
      <td className="nw-num" data-label="Forecast">{event.forecast ?? '—'}</td>
      <td className="nw-num" data-label="Previous">{event.previous ?? '—'}</td>
    </tr>
  );
}

/** One table, a tbody per local day. `nextId` outlines the next upcoming event. */
export default function EventsTable({ days, nextId, timeZone, zone }) {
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
              <EventRow key={event.id} event={event} isNext={event.id === nextId} timeZone={timeZone} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
