import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { usePlanCalendar } from '../../../hooks/usePlanCalendar';
import { formatCalendarDaySummary } from '../../../lib/compounding/calendarPnL';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { CALENDAR_WEEKDAYS, nextStepLine } from '../../../lib/compounding/planSheet';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import { pnlTone } from './tones';

function dayLabel(cell) {
  const date = new Date(`${cell.date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  return cell.entry ? `${date}, ${formatMoney(cell.entry.amount)}, ${formatCalendarDaySummary(cell.entry)}` : date;
}

/** The plan's P&L tab: a month of daily totals; a click picks the date results are logged for. */
export default function PlanCalendar({ trades, config, selectedDate, onSelectDate }) {
  const cal = usePlanCalendar({ trades, config, selectedDate });
  const entry = cal.selectedEntry;

  return (
    <GlassCard className="pv-cal">
      <div className="pv-cal__bar">
        <IconButton label="Previous month" onClick={cal.prevMonth}>
          <LuChevronLeft aria-hidden="true" />
        </IconButton>
        <h3 className="pv-cal__month" aria-live="polite">{cal.monthName}</h3>
        <IconButton label="Next month" onClick={cal.nextMonth}>
          <LuChevronRight aria-hidden="true" />
        </IconButton>
      </div>

      <div className="pv-cal__grid">
        {CALENDAR_WEEKDAYS.map((d, i) => (
          <div key={`${d}-${i}`} className="pv-cal__dow" aria-hidden="true">{d}</div>
        ))}
        {cal.cells.map((cell) => (cell.blank ? (
          <div key={cell.key} aria-hidden="true" />
        ) : (
          <button
            key={cell.key}
            type="button"
            className="pv-day"
            data-tone={cell.entry ? pnlTone(cell.entry.amount) : undefined}
            data-today={cell.today || undefined}
            aria-pressed={cell.selected}
            aria-current={cell.today ? 'date' : undefined}
            aria-label={dayLabel(cell)}
            onClick={() => onSelectDate(cell.date)}
          >
            <span className="pv-day__num">{cell.day}</span>
            {cell.entry ? (
              <span className="pv-day__pnl num">{formatMoney(cell.entry.amount, { compact: true })}</span>
            ) : null}
          </button>
        )))}
      </div>

      <div className="pv-cal__sel" aria-live="polite">
        <p className="pv-strong num">Selected: {selectedDate}</p>
        {entry ? (
          <p>
            {formatCalendarDaySummary(entry)} ·{' '}
            <span className="num" data-tone={pnlTone(entry.amount)}>{formatMoney(entry.amount)}</span>
          </p>
        ) : (
          <p className="pv-faint">No compounding trades this day yet.</p>
        )}
        <p className="pv-cal__next">{nextStepLine(cal.preview)}</p>
      </div>
    </GlassCard>
  );
}
