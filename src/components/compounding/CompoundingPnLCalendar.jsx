import { usePlanCalendar } from '../../hooks/usePlanCalendar';
import { formatCalendarDaySummary } from '../../lib/compounding/calendarPnL';
import { formatMoney } from '../../lib/compounding/formatMoney';
import { CALENDAR_WEEKDAYS, nextStepLine } from '../../lib/compounding/planSheet';
import { btnGhost, card, cardBody } from '../../lib/ui';
import { pnlToneClass } from './CompoundingUI';

export default function CompoundingPnLCalendar({ trades, config, selectedDate, onSelectDate }) {
  const { monthName, cells, selectedEntry, preview, prevMonth, nextMonth } = usePlanCalendar({
    trades,
    config,
    selectedDate,
  });

  return (
    <div className={`${card} ${cardBody} flex h-full min-h-0 w-full flex-col gap-4`}>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <button type="button" className={btnGhost} onClick={prevMonth} aria-label="Previous month">
          Prev
        </button>
        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 sm:text-lg">{monthName}</h3>
        <button type="button" className={btnGhost} onClick={nextMonth} aria-label="Next month">
          Next
        </button>
      </div>

      <div className="grid shrink-0 grid-cols-7 gap-1.5 sm:gap-2">
        {CALENDAR_WEEKDAYS.map((day, i) => (
          <div key={`${day}-${i}`} className="py-1 text-center text-xs font-semibold text-zinc-400 sm:text-sm">
            {day}
          </div>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-7 gap-1.5 sm:gap-2">
        {cells.map((cell) => {
          if (cell.blank) return <div key={cell.key} className="min-h-0" />;
          const { day, entry: dayData, selected: isSelected, today: isToday } = cell;
          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDate(cell.date)}
              className={`flex min-h-[4.5rem] flex-col items-center justify-center rounded-xl border text-center text-xs transition sm:min-h-0 sm:text-sm ${
                isSelected
                  ? 'border-violet-400 dark:border-violet-500 bg-violet-50 dark:bg-violet-950/40 ring-2 ring-violet-200 dark:ring-violet-800'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-violet-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
              } ${isToday && !isSelected ? 'border-violet-200 dark:border-violet-800' : ''}`}
            >
              <div className="font-semibold text-zinc-800 dark:text-zinc-200">{day}</div>
              {dayData ? (
                <div className={`mt-1 tabular-nums ${pnlToneClass(dayData.amount)}`}>
                  {formatMoney(dayData.amount, { compact: true })}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-4 py-3 text-sm text-zinc-600 dark:text-zinc-300">
        <div className="font-medium text-zinc-900 dark:text-zinc-100">Selected: {selectedDate}</div>
        {selectedEntry ? (
          <p className="mt-1">
            {formatCalendarDaySummary(selectedEntry)} ·{' '}
            <span className={pnlToneClass(selectedEntry.amount)}>{formatMoney(selectedEntry.amount)}</span>
          </p>
        ) : (
          <p className="mt-1 text-zinc-400">No compounding trades this day yet.</p>
        )}
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {nextStepLine(preview)}
        </p>
      </div>
    </div>
  );
}
