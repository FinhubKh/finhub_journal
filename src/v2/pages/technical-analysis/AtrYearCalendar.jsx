import { useMemo } from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { MONTHS, MONTHS_SHORT, WEEKDAY_COLUMNS, WEEK_DAYS } from '../../../lib/calendarCells';
import { stepYear, yearChoices } from '../../../lib/calendarView';
import { ATR_REGIMES, buildAtrMiniMonth } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue } from '../../../lib/technicalAnalysis/pairs';
import { IconButton } from '../../ui/IconButton';
import Select from '../../ui/Select';

function MiniMonthCard({ year, month, dayMap, includeWeekends, today, period, unit, meta, onSelectMonth }) {
  const mini = useMemo(
    () => buildAtrMiniMonth(year, month, dayMap, { includeWeekends, today }),
    [year, month, dayMap, includeWeekends, today],
  );
  const columns = includeWeekends ? WEEK_DAYS : WEEKDAY_COLUMNS;
  const avgText = mini.avgAtr != null
    ? formatAtrValue(mini.avgAtr, { unit, meta, pctValue: mini.avgAtrPct, compact: true })
    : '—';

  return (
    <button
      type="button"
      className="ta-month-card"
      onClick={() => onSelectMonth(month)}
      aria-label={`${MONTHS[month - 1]} ${year}: average ATR(${period}) ${avgText}, ${mini.count} trading days`}
    >
      <span className="ta-month-card__head">
        <span className="ta-month-card__name">{MONTHS_SHORT[month - 1]}</span>
        <span className="ta-month-card__sum ta-num">
          <span className="ta-month-card__avg">{avgText}</span>
          <span className="ta-month-card__days">{mini.count}d</span>
        </span>
      </span>

      <span className={`ta-mini${includeWeekends ? ' ta-mini--7' : ''}`} aria-hidden="true">
        {columns.map((d) => (
          <span key={d} className="ta-mini__dow">{d[0]}</span>
        ))}
        {Array.from({ length: mini.leading }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {mini.cells.map((c) => (
          <span
            key={c.ds}
            className="ta-mini__day"
            data-regime={c.regime}
            data-today={c.isToday || undefined}
          >
            {c.day}
          </span>
        ))}
      </span>
    </button>
  );
}

export default function AtrYearCalendar({
  year,
  years,
  dayMap,
  includeWeekends,
  today,
  period,
  unit,
  meta,
  onYearChange,
  onSelectMonth,
}) {
  const choices = useMemo(() => yearChoices(years, year), [years, year]);
  const yearSelectOpts = useMemo(
    () => choices.map((y) => ({ value: String(y), label: String(y) })),
    [choices],
  );
  const prevYear = stepYear(year, -1, years);
  const nextYear = stepYear(year, 1, years);

  const activeMonths = useMemo(() => {
    const out = [];
    for (let m = 1; m <= 12; m += 1) {
      const prefix = `${year}-${String(m).padStart(2, '0')}-`;
      if (Object.keys(dayMap).some((ds) => ds.startsWith(prefix))) {
        out.push(m);
      }
    }
    return out;
  }, [year, dayMap]);

  return (
    <section className="v2-glass ta-board ta-board--year" data-guide="calendar" aria-label={`${meta?.label || ''} ${year} ATR overview`}>
      <div className="ta-board__head">
        <div className="ta-board__head-left">
          <h2 className="ta-board__title" aria-live="polite">{year} Overview</h2>
          <span className="ta-board__sub">{activeMonths.length} active {activeMonths.length === 1 ? 'month' : 'months'}</span>
        </div>

        <div className="ta-board__nav">
          <IconButton label="Previous year" disabled={prevYear == null} onClick={() => onYearChange(prevYear)}>
            <LuChevronLeft aria-hidden="true" />
          </IconButton>
          <Select
            aria-label="Year"
            value={String(year)}
            onChange={(e) => onYearChange(Number(e.target.value))}
            options={yearSelectOpts}
          />
          <IconButton label="Next year" disabled={nextYear == null} onClick={() => onYearChange(nextYear)}>
            <LuChevronRight aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      {activeMonths.length === 0 ? (
        <div className="ta-empty">
          <p className="ta-empty__title">No daily ATR bars in {year}</p>
          <p className="ta-empty__sub">Select another year in the 5-year history window.</p>
        </div>
      ) : (
        <div className="ta-months">
          {activeMonths.map((month) => (
            <MiniMonthCard
              key={month}
              year={year}
              month={month}
              dayMap={dayMap}
              includeWeekends={includeWeekends}
              today={today}
              period={period}
              unit={unit}
              meta={meta}
              onSelectMonth={onSelectMonth}
            />
          ))}
        </div>
      )}

      <div className="ta-board__foot">
        <div className="ta-legend" aria-label="Volatility regime legend">
          {Object.values(ATR_REGIMES).map((r) => (
            <span key={r.id} className="ta-legend__item">
              <span className="ta-legend__swatch" data-regime={r.id} aria-hidden="true" />
              <span>{r.label}</span>
              <span className="ta-legend__range ta-num">{r.range}</span>
            </span>
          ))}
        </div>
        <span className="ta-board__hint">Select a month to inspect daily cells</span>
      </div>
    </section>
  );
}
