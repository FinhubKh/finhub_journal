import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LuArrowRight } from 'react-icons/lu';
import { useCalendarFilter } from '../../../hooks/useCalendarFilter';
import { useHighImpactEvents } from '../../../hooks/useEconomicCalendar';
import { useNow } from '../../../hooks/useNow';
import {
  countdownText,
  formatEventWhen,
  upcomingHighImpact,
  viewerTimeZone,
} from '../../../lib/economicCalendar';
import { AI_NOTICE_ID } from '../news/aiNotice';
import { V2_DASHBOARD } from '../../shell/nav';
import GlassCard from '../../ui/GlassCard';

const TIME_ZONE = viewerTimeZone();

/**
 * The next three high-impact events in the next seven days, in the currencies chosen on the
 * News page, with a countdown to the first (updated every minute). Renders nothing when there
 * are none or the load failed, so it never holds up the rest of Overview.
 */
export default function NextEventsCard() {
  const now = useNow();
  const [filter] = useCalendarFilter();
  const events = useHighImpactEvents();
  const next = useMemo(
    () => upcomingHighImpact(events, now, { currencies: filter.currencies }),
    [events, now, filter.currencies],
  );
  if (next.length === 0) return null;
  const [first] = next;

  return (
    <GlassCard
      className="ov-news"
      title="Next high-impact events"
      actions={(
        <Link className="ov-news__link" to={`${V2_DASHBOARD}/economic-calendar`}>
          Open News
          <LuArrowRight aria-hidden="true" />
        </Link>
      )}
    >
      <p className="ov-news__lead">
        <span className="ov-news__countdown">{countdownText(first.starts_at, now)}</span>
        <span className="ov-news__lead-title">{`${first.currency} ${first.title}`}</span>
      </p>
      <ol className="ov-news__list">
        {next.map((event) => (
          <li key={event.id} className="ov-news__item">
            <span className="ov-news__cur">{event.currency}</span>
            <span className="ov-news__title" title={event.title}>{event.title}</span>
            <span className="ov-news__when">
              {formatEventWhen(event, TIME_ZONE)}
              {event.prediction ? (
                <>
                  {' · '}
                  <Link
                    className="ov-news__ai"
                    to={`${V2_DASHBOARD}/economic-calendar#${AI_NOTICE_ID}`}
                    title="AI-generated estimate (Finhub Intelligent), not financial advice. Opens the notice on the News page."
                  >
                    {`AI est. ${event.prediction}`}
                    <span className="sr-only"> (AI-generated estimate; opens the AI notice on the News page)</span>
                  </Link>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </GlassCard>
  );
}
