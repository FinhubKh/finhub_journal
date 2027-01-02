import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LuArrowLeft, LuExternalLink } from 'react-icons/lu';
import { fetchEconomicEvent } from '../../../api/markets';
import {
  formatEventWhen,
  impactLabel,
  predictionBiasInfo,
  predictionConfidenceLabel,
  predictionConsensusDisplay,
  predictionGoldDirection,
  viewerTimeZone,
} from '../../../lib/economicCalendar';
import { hasRichPrediction, predictionSourcesList } from '../../../lib/predictionDetail';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import CurrencyFlag from './CurrencyFlag';
import GoldDirection from './GoldDirection';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import './news.css';

const TZ = viewerTimeZone();

const nonEmptyField = (value) => typeof value === 'string' && value.trim() !== '';

function BriefSection({ label, children }) {
  return (
    <section className="nw-brief__section">
      <h2 className="nw-brief__label">{label}</h2>
      {children}
    </section>
  );
}

export default function PredictionDetailPage() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchEconomicEvent(eventId)
      .then((row) => { if (!cancelled) setEvent(row); })
      .catch((err) => { if (!cancelled) setError(err?.message || 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [eventId]);

  const back = () => navigate(`${V2_DASHBOARD}/economic-calendar`);

  if (loading) {
    return (
      <div className="nw-detail">
        <Skeleton height={28} />
        <Skeleton height={160} />
        <Skeleton height={280} />
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="nw-detail">
        <Button onClick={back}><LuArrowLeft aria-hidden="true" /> Back to calendar</Button>
        <GlassCard>
          <h2 className="nw-detail__title">Event not found</h2>
          <p className="v2-dim">{error || 'This economic event is missing or no longer available.'}</p>
        </GlassCard>
      </div>
    );
  }

  const bias = predictionBiasInfo(event.prediction_bias);
  const confidence = predictionConfidenceLabel(event.prediction_confidence);
  const display = predictionConsensusDisplay(event);
  const gold = predictionGoldDirection(event);
  const rich = hasRichPrediction(event);
  const sources = predictionSourcesList(event.prediction_sources);

  return (
    <div className="nw-detail">
      <div className="nw-detail__nav">
        <Button onClick={back}><LuArrowLeft aria-hidden="true" /> Back to calendar</Button>
      </div>

      <article className="v2-glass nw-brief">
        <header className="nw-brief__head">
          <div className="nw-brief__heading">
            <h1 className="nw-brief__title">{event.title}</h1>
            <div className="nw-brief__meta">
              <Badge tone="accent"><CurrencyFlag currency={event.currency} /></Badge>
              <span className="nw-impact" data-impact={event.impact}>
                <span className="nw-swatch" data-impact={event.impact} aria-hidden="true" />
                {impactLabel(event.impact)}
              </span>
              <time className="nw-brief__when" dateTime={event.starts_at || undefined}>
                {formatEventWhen(event, TZ)}
              </time>
            </div>
          </div>
        </header>

        <dl className="nw-release">
          <div className="nw-release__cell nw-release__cell--ai">
            <dt>Finhub Intelligent</dt>
            <dd className="num">
              {display ? (
                <>
                  <span className="nw-release__estimate">
                    {display.symbol ? <span className="nw-pred__vs" aria-hidden="true">{display.symbol}</span> : null}
                    <span className={display.vs === 'in_line' ? 'nw-pred__inline' : 'nw-pred__val'}>{display.compact}</span>
                  </span>
                  <span
                    className="nw-pred-tag"
                    data-bias={event.prediction_bias || 'neutral'}
                    data-directional={bias.directional || undefined}
                  >
                    {`${bias.symbol} ${bias.label}`}
                  </span>
                </>
              ) : (
                <span className="nw-pred-empty">—</span>
              )}
            </dd>
            {confidence ? <p className="nw-release__confidence">Confidence · {confidence}</p> : null}
            {gold ? (
              <div className="nw-release__gold">
                <span className="nw-release__gold-row">Gold direction <GoldDirection event={event} /></span>
                <p className="nw-release__confidence" aria-hidden="true">{gold.reason}</p>
              </div>
            ) : null}
          </div>
          <div className="nw-release__cell">
            <dt>Forecast</dt>
            <dd className="num">{event.forecast ?? '—'}</dd>
          </div>
          <div className="nw-release__cell">
            <dt>Previous</dt>
            <dd className="num">{event.previous ?? '—'}</dd>
          </div>
          <div className="nw-release__cell">
            <dt>Actual</dt>
            <dd className="num">{event.actual ?? '—'}</dd>
          </div>
        </dl>

        {rich ? (
          <div className="nw-brief__analysis">
            <div className="nw-brief__grid">
              <BriefSection label="What this is">
                <p className="nw-brief__prose">{event.prediction_about}</p>
              </BriefSection>
              {nonEmptyField(event.prediction_impact) ? (
                <BriefSection label="Market impact">
                  <p className="nw-brief__prose">{event.prediction_impact}</p>
                </BriefSection>
              ) : null}
            </div>
            {nonEmptyField(event.prediction_why) ? (
              <BriefSection label="Why this prediction">
                <p className="nw-brief__prose">{event.prediction_why}</p>
              </BriefSection>
            ) : null}
            <BriefSection label="Sources">
              {sources.length === 0 ? (
                <p className="v2-dim">No cited sources for this analysis.</p>
              ) : (
                <ul className="nw-brief__sources">
                  {sources.map((s) => (
                    <li key={`${s.title}|${s.url}`}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.title}
                        <LuExternalLink aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <p className="nw-brief__note">Sources are model-cited and may be imperfect — verify before trading.</p>
            </BriefSection>
          </div>
        ) : (
          <div className="nw-brief__analysis">
            <BriefSection label="Analysis">
              {event.prediction_rationale ? (
                <p className="nw-brief__prose">{event.prediction_rationale}</p>
              ) : event.prediction ? (
                <p className="v2-dim">Short rationale pending</p>
              ) : (
                <p className="v2-dim">No prediction yet for this event.</p>
              )}
              {event.prediction ? (
                <p className="nw-brief__note">Full analysis generating… Check back after the next Finhub Intelligent run.</p>
              ) : null}
            </BriefSection>
          </div>
        )}
      </article>

      <p className="nw-detail__disclaimer">
        <strong>Prediction notice:</strong> Finhub Intelligent estimates are based only on currently available sources and macro data. Actual releases can differ sharply and trading carries risk — use for informational reference only, not financial advice.
      </p>
    </div>
  );
}
