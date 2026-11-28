import { useMemo, useState } from 'react';
import { LuTriangleAlert } from 'react-icons/lu';
import { useCalendarFilter } from '../../../hooks/useCalendarFilter';
import { useEconomicCalendar } from '../../../hooks/useEconomicCalendar';
import { useNow } from '../../../hooks/useNow';
import {
  filterEvents,
  groupEventsByDay,
  nextUpcomingEvent,
  staleNote,
  viewerTimeZone,
  weekStartFor,
  zoneLabel,
} from '../../../lib/economicCalendar';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import EventsTable from './EventsTable';
import NewsToolbar from './NewsToolbar';
import './news.css';

const TIME_ZONE = viewerTimeZone();

export default function NewsPage() {
  const now = useNow();
  const currentWeek = weekStartFor(now);
  const [weekStart, setWeekStart] = useState(currentWeek);
  const [filter, setFilter] = useCalendarFilter();
  const cal = useEconomicCalendar(weekStart);
  const visible = useMemo(() => filterEvents(cal.events, filter), [cal.events, filter]);
  const days = useMemo(() => groupEventsByDay(visible, TIME_ZONE), [visible]);
  const nextAt = nextUpcomingEvent(visible, now)?.starts_at ?? null;
  const zone = zoneLabel(TIME_ZONE, now);
  const stale = staleNote(cal.status, now);

  let body;
  if (cal.loading) {
    body = (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading the calendar</span>
        <Skeleton height={420} />
      </div>
    );
  } else if (cal.error) {
    body = (
      <GlassCard title="Could not load the calendar" role="alert">
        <p className="v2-dim">{cal.error}</p>
        <Button className="nw-retry" onClick={cal.retry}>Retry</Button>
      </GlassCard>
    );
  } else if (cal.events.length === 0) {
    body = (
      <GlassCard className="nw-empty">
        <p className="nw-empty__title">No saved events for this week</p>
        <p className="v2-dim">The calendar keeps every week from the day it was switched on.</p>
      </GlassCard>
    );
  } else if (visible.length === 0) {
    body = (
      <GlassCard className="nw-empty">
        <p className="nw-empty__title">No events match these filters</p>
        <p className="v2-dim">Choose more currencies or impacts.</p>
      </GlassCard>
    );
  } else {
    body = <EventsTable days={days} nextAt={nextAt} timeZone={TIME_ZONE} zone={zone} />;
  }

  return (
    <>
      <header className="nw-head">
        <p className="nw-eyebrow">Economic calendar</p>
        <NewsToolbar
          weekStart={weekStart}
          currentWeek={currentWeek}
          firstWeek={cal.firstWeek}
          onWeek={setWeekStart}
          filter={filter}
          onFilter={setFilter}
          now={now}
        />
        <p className="nw-sub">
          <span>{`Times in ${zone}`}</span>
          <span>Actuals appear when the next release is published.</span>
          {stale ? <span className="nw-stale">{stale}</span> : null}
        </p>
      </header>

      <div className="nw-notice" role="note">
        <LuTriangleAlert className="nw-notice__icon" aria-hidden="true" />
        <p className="nw-notice__text">
          <strong>Prediction notice:</strong> Finhub Intelligent estimates are based only on currently available sources and macro data. Actual releases can differ sharply and trading carries risk — use for informational reference only, not financial advice.
        </p>
      </div>

      {body}

      <p className="nw-attrib">Data: Forex Factory · Predictions: Finhub Intelligent</p>
    </>
  );
}
