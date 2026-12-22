import { Fragment, useMemo } from 'react';
import { LuArrowLeft, LuChevronLeft, LuChevronRight, LuShare2 } from 'react-icons/lu';
import {
  MONTHS,
  WEEKDAY_COLUMNS,
  buildMonthWeeks,
  rowsToMap,
  weekRangeLabel,
} from '../../../lib/calendarCells';
import { bestWeek, dayCell, monthSummary, todayString } from '../../../lib/calendarView';
import { fmtPnlStrict } from '../../../lib/format';
import { countLabel } from '../../../lib/tradeLogView';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import Kpi from '../../ui/Kpi';
import Skeleton from '../../ui/Skeleton';

function dayLabel(cell, pnlText) {
  const date = new Date(`${cell.ds}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const parts = [date];
  if (cell.active) parts.push(pnlText, countLabel(cell.trades, 'trade'));
  if (cell.manual) parts.push('manual PnL');
  return parts.join(', ');
}

const ACTION_LABEL = { edit: 'Edit manual PnL', view: 'View trades' };

/** action: 'edit' (portfolio manual PnL), 'view' (open the day's trades) or null (not clickable). */
function DayCell({ cell, denomination, action, onAction }) {
  const pnlText = fmtPnlStrict(cell.pnl, denomination);
  const content = (
    <>
      <span className="cal-day__top">
        <span className="cal-day__num">{cell.day}</span>
        {cell.manual ? <span className="cal-m" title="Manual PnL">M</span> : null}
      </span>
      {cell.active ? (
        <>
          <span className="cal-day__pnl" title={pnlText}>{pnlText}</span>
          <span className="cal-day__trades">{countLabel(cell.trades, 'trade')}</span>
        </>
      ) : null}
      {!cell.active && action === 'edit' ? <span className="cal-day__add">Tap to add</span> : null}
    </>
  );
  const attrs = {
    className: 'cal-day',
    'data-tone': cell.tone,
    'data-weekend': cell.weekend || undefined,
    'data-today': cell.isToday || undefined,
    'aria-current': cell.isToday ? 'date' : undefined,
  };

  if (action) {
    return (
      <button
        type="button"
        {...attrs}
        aria-label={`${dayLabel(cell, pnlText)}. ${ACTION_LABEL[action]}`}
        onClick={() => onAction(action, cell)}
      >
        {content}
      </button>
    );
  }
  return <div {...attrs}>{content}</div>;
}

/**
 * onShare: optional. When given, a share icon opens it for months with real trades.
 * onShareWeek: optional. When given, active week cells with real trades become clickable to share weekly PnL.
 * The journal calendar passes them; backtest and shared calendars don't, keeping this component free of app data.
 */
export default function MonthDetail({ cal, header = null, onShare = null, onShareWeek = null }) {
  const today = todayString();
  const d = cal.denomination;
  const { weeks, dayMap } = useMemo(() => {
    const map = rowsToMap(cal.monthDays);
    return { weeks: buildMonthWeeks(cal.year, cal.month, map, cal.overrideMap, cal.useOverrides), dayMap: map };
  }, [cal.year, cal.month, cal.monthDays, cal.overrideMap, cal.useOverrides]);
  const summary = monthSummary({
    year: cal.year,
    month: cal.month,
    days: cal.monthDays,
    overrideMap: cal.overrideMap,
    useOverrides: cal.useOverrides,
  });
  const best = bestWeek(weeks);
  const label = `${MONTHS[cal.month - 1]} ${cal.year}`;
  const tone = (n) => (n >= 0 ? 'good' : 'bad');
  // Days with trades open the trade-history popup; empty days in portfolio view edit manual PnL.
  const actionFor = (cell) => {
    if (cell.active && cal.openDay) return 'view';
    if (cal.useOverrides) return 'edit';
    return null;
  };
  const onDayAction = (action, cell) => {
    if (action === 'edit') cal.openDayEditor(cell.ds, cell.row, cell.override);
    else cal.openDay?.(cell.ds, cell.row);
  };
  let hint = null;
  if (cal.openDay && onShareWeek) hint = 'Click a day to see trades, or click a week to share weekly PnL.';
  else if (cal.openDay) hint = 'Click a day with trades to see them.';
  else if (cal.useOverrides) hint = 'Click any day to set or edit manual PnL.';

  return (
    <>
      <div className={`cal-bar${header ? ' cal-bar--split' : ''}`}>
        <div className="cal-bar__start">
          <Button variant="ghost" onClick={cal.backToYear}>
            <LuArrowLeft aria-hidden="true" />
            {cal.year}
          </Button>
        </div>
        {header ? <div className="cal-bar__center">{header}</div> : null}
        <div className="cal-bar__group cal-bar__end">
          <IconButton label="Previous month" onClick={cal.prevMonth}>
            <LuChevronLeft aria-hidden="true" />
          </IconButton>
          <span className="cal-bar__label" aria-live="polite">{label}</span>
          <IconButton label="Next month" onClick={cal.nextMonth}>
            <LuChevronRight aria-hidden="true" />
          </IconButton>
          {onShare && summary.actualTrades > 0 ? (
            <IconButton label="Share this month" onClick={onShare}>
              <LuShare2 aria-hidden="true" />
            </IconButton>
          ) : null}
        </div>
      </div>

      {hint ? <p className="v2-dim cal-hint">{hint}</p> : null}

      <section className="v2-glass cal-board" aria-label={`${label} by day`}>
        {cal.loading ? (
          <Skeleton height={440} />
        ) : (
          <div className="cal-board__scroll">
            <div className="cal-grid">
              {WEEKDAY_COLUMNS.map((w) => (
                <div key={w} className="cal-dow">{w}</div>
              ))}
              <div className="cal-dow cal-dow--week">Week</div>
              {weeks.map((week) => (
                <Fragment key={week.index}>
                  {week.days.slice(0, 5).map((ds, i) => {
                    if (!ds) return <div key={`blank-${week.index}-${i}`} className="cal-day cal-day--blank" aria-hidden="true" />;
                    const cell = dayCell(ds, { dayMap, overrideMap: cal.overrideMap, useOverrides: cal.useOverrides, today });
                    return (
                      <DayCell
                        key={ds}
                        cell={cell}
                        denomination={d}
                        action={actionFor(cell)}
                        onAction={onDayAction}
                      />
                    );
                  })}
                  {(() => {
                    const weekTone = week.weekActive ? tone(week.weekPnl) : 'none';
                    const rangeText = weekRangeLabel(week.days);
                    const pnlText = week.weekActive ? fmtPnlStrict(week.weekPnl, d) : '—';
                    const weekDates = week.days.filter(Boolean);
                    const canShareWeek = Boolean(
                      onShareWeek
                      && weekDates.length > 0
                      && weekDates.some((ds) => Number(dayMap[ds]?.trades) > 0),
                    );
                    const body = (
                      <>
                        {canShareWeek ? <LuShare2 className="cal-week__share" aria-hidden="true" /> : null}
                        <span className="cal-week__range">{rangeText}</span>
                        <span className="cal-week__pnl">{pnlText}</span>
                        {week.weekTrades > 0 ? <span className="cal-week__trades">{countLabel(week.weekTrades, 'trade')}</span> : null}
                      </>
                    );
                    if (canShareWeek) {
                      return (
                        <button
                          type="button"
                          className="cal-week cal-week--share"
                          data-tone={weekTone}
                          title="Share weekly PnL"
                          aria-label={`Share weekly PnL for ${rangeText} ${label}: ${pnlText}, ${countLabel(week.weekTrades, 'trade')}`}
                          onClick={() => onShareWeek({
                            start: weekDates[0],
                            end: weekDates[weekDates.length - 1],
                          })}
                        >
                          {body}
                        </button>
                      );
                    }
                    return (
                      <div className="cal-week" data-tone={weekTone}>
                        {body}
                      </div>
                    );
                  })()}
                </Fragment>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="cal-kpis">
        <Kpi
          label="Monthly PnL"
          value={summary.hasActivity ? fmtPnlStrict(summary.pnl, d) : '—'}
          tone={summary.hasActivity ? tone(summary.pnl) : 'neutral'}
        />
        <Kpi label="Trades" value={summary.hasActivity ? summary.trades : '—'} />
        <Kpi label="Win rate" value={summary.winRate != null ? `${summary.winRate}%` : '—'} />
        <Kpi
          label="Best week"
          value={best ? fmtPnlStrict(best.weekPnl, d) : '—'}
          hint={best ? weekRangeLabel(best.days) : undefined}
          tone={best ? tone(best.weekPnl) : 'neutral'}
        />
      </div>
    </>
  );
}
