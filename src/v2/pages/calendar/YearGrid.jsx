import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { MONTHS, MONTHS_SHORT, WEEKDAY_COLUMNS } from '../../../lib/calendarCells';
import {
  activeMonthsInYear,
  miniMonth,
  monthSummary,
  stepYear,
  todayString,
  yearChoices,
  yearOptions,
} from '../../../lib/calendarView';
import { fmtPnlStrict } from '../../../lib/format';
import { countLabel } from '../../../lib/tradeLogView';
import { IconButton } from '../../ui/IconButton';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';

function MonthCard({ cal, month, today }) {
  const days = cal.yearDays[month] || [];
  const opts = { year: cal.year, month, days, overrideMap: cal.overrideMap, useOverrides: cal.useOverrides };
  const summary = monthSummary(opts);
  const { leading, cells } = miniMonth({ ...opts, today });
  const pnlText = fmtPnlStrict(summary.pnl, cal.denomination);
  const tradesText = countLabel(summary.trades, 'trade');

  return (
    <button
      type="button"
      className="v2-glass cal-month"
      onClick={() => cal.openMonth(month)}
      aria-label={`${MONTHS[month - 1]} ${cal.year}${summary.hasActivity ? `: ${pnlText}, ${tradesText}` : ': no trades'}`}
    >
      <span className="cal-month__head">
        <span className="cal-month__name">{MONTHS_SHORT[month - 1]}</span>
        {summary.hasActivity ? (
          <span className="cal-month__sum">
            <span className="cal-month__pnl num" data-tone={summary.pnl >= 0 ? 'good' : 'bad'}>{pnlText}</span>
            <span className="cal-month__trades">{tradesText}</span>
          </span>
        ) : null}
      </span>
      <span className="cal-mini" aria-hidden="true">
        {WEEKDAY_COLUMNS.map((d) => <span key={d} className="cal-mini__dow">{d[0]}</span>)}
        {Array.from({ length: leading }, (_, i) => <span key={`blank-${i}`} />)}
        {cells.map((c) => (
          <span
            key={c.ds}
            className="cal-mini__day"
            data-tone={c.tone}
            data-today={c.isToday || undefined}
          >
            {c.day}
          </span>
        ))}
      </span>
    </button>
  );
}

/** cal.years (optional): only these years are offered, and the arrows step through them. */
export default function YearGrid({ cal, header = null }) {
  const currentYear = new Date().getFullYear();
  const today = todayString();
  const choices = cal.years ? yearChoices(cal.years, cal.year) : yearOptions(currentYear, cal.year);
  const years = choices.map((y) => ({ value: String(y), label: String(y) }));
  const prevYear = stepYear(cal.year, -1, cal.years);
  const nextYear = stepYear(cal.year, 1, cal.years);
  const activeMonths = cal.loading
    ? []
    : activeMonthsInYear({
      year: cal.year,
      yearDays: cal.yearDays,
      overrideMap: cal.overrideMap,
      useOverrides: cal.useOverrides,
    });

  return (
    <div className="cal-year">
      <div className="cal-bar cal-bar--year">
        {header ? <div className="cal-bar__center">{header}</div> : null}
        <div className="cal-bar__group cal-bar__year-nav">
          <IconButton label="Previous year" disabled={prevYear == null} onClick={() => cal.setYear(prevYear)}>
            <LuChevronLeft aria-hidden="true" />
          </IconButton>
          <Select aria-label="Year" value={String(cal.year)} onChange={(e) => cal.setYear(Number(e.target.value))} options={years} />
          <IconButton label="Next year" disabled={nextYear == null} onClick={() => cal.setYear(nextYear)}>
            <LuChevronRight aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      {cal.loading ? (
        <div className="cal-months">
          {[1, 2, 3, 4].map((n) => <Skeleton key={n} height={180} />)}
        </div>
      ) : activeMonths.length === 0 ? (
        <div className="v2-glass cal-empty">
          <p className="cal-empty__title">No trades in {cal.year}</p>
          <p className="cal-empty__sub">Months with trades will appear here automatically.</p>
        </div>
      ) : (
        <div className="cal-months">
          {activeMonths.map((month) => (
            <MonthCard key={month} cal={cal} month={month} today={today} />
          ))}
        </div>
      )}
    </div>
  );
}
