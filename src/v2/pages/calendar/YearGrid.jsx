import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { MONTHS, MONTHS_SHORT, WEEK_DAYS } from '../../../lib/calendarCells';
import { miniMonth, monthSummary, todayString, yearOptions } from '../../../lib/calendarView';
import { fmtPnlStrict } from '../../../lib/format';
import { countLabel } from '../../../lib/tradeLogView';
import { Button } from '../../ui/Button';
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
        {WEEK_DAYS.map((d) => <span key={d} className="cal-mini__dow">{d[0]}</span>)}
        {Array.from({ length: leading }, (_, i) => <span key={`blank-${i}`} />)}
        {cells.map((c) => (
          <span
            key={c.ds}
            className="cal-mini__day"
            data-tone={c.tone}
            data-weekend={c.weekend || undefined}
            data-today={c.isToday || undefined}
          >
            {c.day}
          </span>
        ))}
      </span>
    </button>
  );
}

export default function YearGrid({ cal }) {
  const currentYear = new Date().getFullYear();
  const today = todayString();
  const years = yearOptions(currentYear, cal.year).map((y) => ({ value: String(y), label: String(y) }));

  return (
    <>
      <div className="cal-bar">
        <div className="cal-bar__group">
          <IconButton label="Previous year" onClick={() => cal.setYear(cal.year - 1)}>
            <LuChevronLeft aria-hidden="true" />
          </IconButton>
          <Select aria-label="Year" value={String(cal.year)} onChange={(e) => cal.setYear(Number(e.target.value))} options={years} />
          <IconButton label="Next year" onClick={() => cal.setYear(cal.year + 1)}>
            <LuChevronRight aria-hidden="true" />
          </IconButton>
        </div>
        {cal.year !== currentYear ? (
          <Button variant="ghost" onClick={() => cal.setYear(currentYear)}>Go to {currentYear}</Button>
        ) : null}
      </div>

      <div className="cal-months">
        {MONTHS.map((name, i) => (cal.loading
          ? <Skeleton key={name} height={196} />
          : <MonthCard key={name} cal={cal} month={i + 1} today={today} />))}
      </div>
    </>
  );
}
