import { Fragment, useMemo } from 'react';
import { LuArrowLeft, LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { MONTHS, WEEKDAY_COLUMNS, WEEK_DAYS } from '../../../lib/calendarCells';
import { ATR_REGIMES, buildAtrMonthWeeks } from '../../../lib/technicalAnalysis/atr';
import { formatAtrValue, formatPct } from '../../../lib/technicalAnalysis/pairs';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';

function dayAriaLabel(ds, row, { period, unit, meta }) {
  const dateText = new Date(`${ds}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  if (!row) return `${dateText}: market closed or no daily data`;
  const atrText = formatAtrValue(row.atr, { unit, meta, pctValue: row.atrPct });
  const rangeText = formatAtrValue(row.range, { unit, meta, pctValue: row.rangePct });
  const regimeLabel = ATR_REGIMES[row.regime]?.label || '';
  return `${dateText}: ATR(${period}) ${atrText}, Daily Range ${rangeText}${regimeLabel ? `, ${regimeLabel} volatility` : ''}. View daily details`;
}

function AtrDayCell({ ds, row, isToday, period, unit, meta, onSelectDay }) {
  const dayNum = Number(ds.slice(8, 10));
  const atrText = row
    ? formatAtrValue(row.atr, { unit, meta, pctValue: row.atrPct, compact: true })
    : null;
  const rangeText = row
    ? formatAtrValue(row.range, { unit, meta, pctValue: row.rangePct, compact: true })
    : null;
  const isExpansion = Boolean(row && Number.isFinite(row.expansion) && row.expansion >= 1.25);

  const attrs = {
    className: 'ta-day',
    'data-regime': row ? row.regime : 'none',
    'data-today': isToday || undefined,
    'aria-current': isToday ? 'date' : undefined,
  };

  if (!row) {
    return (
      <div {...attrs}>
        <span className="ta-day__top">
          <span className="ta-day__num ta-num">{dayNum}</span>
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      {...attrs}
      aria-label={dayAriaLabel(ds, row, { period, unit, meta })}
      onClick={() => onSelectDay(row)}
    >
      <span className="ta-day__top">
        <span className="ta-day__num ta-num">{dayNum}</span>
        {isExpansion ? (
          <span
            className="ta-day__exp ta-num"
            title={`Expansion day: True Range was ${row.expansion.toFixed(2)}× ATR(${period})`}
          >
            {row.expansion.toFixed(1)}×
          </span>
        ) : null}
      </span>
      <span className="ta-day__atr ta-num" title={`Daily ATR(${period}): ${formatAtrValue(row.atr, { unit, meta, pctValue: row.atrPct })}`}>
        {atrText}
      </span>
      <span className="ta-day__rng ta-num" title={`Daily High–Low Range: ${formatAtrValue(row.range, { unit, meta, pctValue: row.rangePct })}`}>
        {rangeText}
      </span>
    </button>
  );
}

export default function AtrMonthCalendar({
  year,
  month,
  dayMap,
  sortedAtr,
  includeWeekends,
  today,
  period,
  unit,
  meta,
  latest,
  summary,
  deltaVs1Y,
  canPrev,
  canNext,
  isLatestMonth,
  onPrevMonth,
  onNextMonth,
  onJumpLatest,
  onOpenYear,
  onSelectDay,
}) {
  const weeks = useMemo(
    () => buildAtrMonthWeeks(year, month, dayMap, { includeWeekends, sortedAtr }),
    [year, month, dayMap, includeWeekends, sortedAtr],
  );
  const columns = includeWeekends ? WEEK_DAYS : WEEKDAY_COLUMNS;
  const label = `${MONTHS[month - 1]} ${year}`;

  const latestAtrStr = latest
    ? formatAtrValue(latest.atr, { unit, meta, pctValue: latest.atrPct, compact: true })
    : null;
  const avgAtrStr = summary?.avgAtr != null
    ? formatAtrValue(summary.avgAtr, { unit, meta, pctValue: summary.avgAtrPct, compact: true })
    : null;
  const peakAtrStr = summary?.peakAtrDay
    ? formatAtrValue(summary.peakAtrDay.atr, { unit, meta, pctValue: summary.peakAtrDay.atrPct, compact: true })
    : null;

  return (
    <section className="v2-glass ta-board" data-guide="calendar" aria-label={`${meta?.label || ''} Daily ATR(${period}) for ${label}`}>
      <div className="ta-board__head">
        <div className="ta-board__head-left">
          <h2 className="ta-board__title" aria-live="polite">{label}</h2>
          <Button variant="ghost" className="ta-year-btn" onClick={onOpenYear}>
            <LuArrowLeft aria-hidden="true" />
            <span>{year}</span>
          </Button>
        </div>

        <div className="ta-board__head-right">
          <div className="ta-board__stats ta-num">
            {latestAtrStr ? (
              <span className="ta-board__stat">
                <span className="ta-board__stat-lbl">ATR({period})</span>
                <strong>{latestAtrStr}</strong>
              </span>
            ) : null}
            {avgAtrStr ? (
              <span className="ta-board__stat">
                <span className="ta-board__stat-lbl">Avg</span>
                <strong>{avgAtrStr}</strong>
                {deltaVs1Y != null ? (
                  <span className="ta-board__delta" data-pos={deltaVs1Y > 0 || undefined}>
                    {formatPct(deltaVs1Y, { signed: true })}
                  </span>
                ) : null}
              </span>
            ) : null}
            {peakAtrStr ? (
              <span className="ta-board__stat">
                <span className="ta-board__stat-lbl">Peak</span>
                <strong>{peakAtrStr}</strong>
              </span>
            ) : null}
          </div>

          <div className="ta-board__nav">
            {!isLatestMonth ? (
              <Button variant="ghost" className="ta-latest-btn" onClick={onJumpLatest}>
                Latest
              </Button>
            ) : null}
            <IconButton label="Previous month" disabled={!canPrev} onClick={onPrevMonth}>
              <LuChevronLeft aria-hidden="true" />
            </IconButton>
            <IconButton label="Next month" disabled={!canNext} onClick={onNextMonth}>
              <LuChevronRight aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </div>

      <div className="ta-board__scroll">
        <div className={`ta-grid${includeWeekends ? ' ta-grid--7' : ''}`}>
          {columns.map((w) => (
            <div key={w} className="ta-dow">{w}</div>
          ))}
          <div className="ta-dow ta-dow--week">Week Avg</div>

          {weeks.map((week) => (
            <Fragment key={week.index}>
              {week.days.map((ds, i) => {
                if (!ds) {
                  return <div key={`blank-${week.index}-${i}`} className="ta-day ta-day--blank" aria-hidden="true" />;
                }
                return (
                  <AtrDayCell
                    key={ds}
                    ds={ds}
                    row={dayMap[ds] || null}
                    isToday={ds === today}
                    period={period}
                    unit={unit}
                    meta={meta}
                    onSelectDay={onSelectDay}
                  />
                );
              })}

              <div className="ta-week" data-regime={week.tradingDays > 0 ? week.regime : 'none'}>
                <span className="ta-week__range">{week.rangeLabel}</span>
                <span className="ta-week__atr ta-num">
                  {week.avgAtr != null
                    ? formatAtrValue(week.avgAtr, { unit, meta, pctValue: week.avgAtrPct, compact: true })
                    : '—'}
                </span>
                {week.avgRange != null ? (
                  <span className="ta-week__sub ta-num">
                    {formatAtrValue(week.avgRange, { unit, meta, pctValue: week.avgRangePct, compact: true })}
                  </span>
                ) : null}
              </div>
            </Fragment>
          ))}
        </div>
      </div>

      <div className="ta-board__foot">
        <div className="ta-legend" aria-label="Volatility regime legend">
          {Object.values(ATR_REGIMES).map((r) => (
            <span key={r.id} className="ta-legend__item">
              <span className="ta-legend__swatch" data-regime={r.id} aria-hidden="true" />
              <span>{r.label}</span>
              <span className="ta-legend__range ta-num">{r.range}</span>
            </span>
          ))}
          <span className="ta-legend__item">
            <span className="ta-legend__pill ta-num" aria-hidden="true">1.3×</span>
            <span>Expansion</span>
          </span>
        </div>
        <span className="ta-board__hint">Top value ATR({period}) · Bottom value H–L range · Click any day for OHLC</span>
      </div>
    </section>
  );
}
