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
  viewerTimeZone,
} from '../../../lib/economicCalendar';
import { hasRichPrediction, predictionSourcesList } from '../../../lib/predictionDetail';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import './news.css';

const TZ = viewerTimeZone();

const nonEmptyField = (value) => typeof value === 'string' && value.trim() !== '';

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
        <Skeleton height={180} />
        <Skeleton height={220} />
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
  const rich = hasRichPrediction(event);
  const sources = predictionSourcesList(event.prediction_sources);

  return (
    <div className="nw-detail">
      <div className="nw-detail__nav">
        <Button onClick={back}><LuArrowLeft aria-hidden="true" /> Back to calendar</Button>
      </div>

      <header className="nw-detail__head">
        <h1 className="nw-detail__title">{event.title}</h1>
        <div className="nw-detail__meta">
          <Badge tone="accent">{event.currency}</Badge>
          <Badge>{impactLabel(event.impact)}</Badge>
          <span className="nw-detail__when">{formatEventWhen(event, TZ)}</span>
        </div>
      </header>

      <GlassCard className="nw-detail__card">
        <h2 className="nw-detail__section-title">Numbers</h2>
        <dl className="nw-pred-grid">
          <div className="nw-pred-stat nw-pred-stat--ai">
            <dt>Finhub Intelligent</dt>
            <dd className="num">
              {display ? (
                <>
                  {display.symbol ? <span className="nw-pred__vs" aria-hidden="true">{display.symbol}</span> : null}
                  <span className={display.vs === 'in_line' ? 'nw-pred__inline' : 'nw-pred__val'}>{display.compact}</span>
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
          </div>
          <div className="nw-pred-stat"><dt>Forecast</dt><dd className="num">{event.forecast ?? '—'}</dd></div>
          <div className="nw-pred-stat"><dt>Previous</dt><dd className="num">{event.previous ?? '—'}</dd></div>
          <div className="nw-pred-stat"><dt>Actual</dt><dd className="num">{event.actual ?? '—'}</dd></div>
        </dl>
        {confidence ? <p className="v2-dim">Confidence: {confidence}</p> : null}
      </GlassCard>

      {rich ? (
        <>
          <GlassCard className="nw-detail__card">
            <h2 className="nw-detail__section-title">What this is</h2>
            <p className="nw-detail__prose">{event.prediction_about}</p>
          </GlassCard>
          {nonEmptyField(event.prediction_impact) ? (
            <GlassCard className="nw-detail__card">
              <h2 className="nw-detail__section-title">Market impact</h2>
              <p className="nw-detail__prose">{event.prediction_impact}</p>
            </GlassCard>
          ) : null}
          {nonEmptyField(event.prediction_why) ? (
            <GlassCard className="nw-detail__card">
              <h2 className="nw-detail__section-title">Why this prediction</h2>
              <p className="nw-detail__prose">{event.prediction_why}</p>
            </GlassCard>
          ) : null}
          <GlassCard className="nw-detail__card">
            <h2 className="nw-detail__section-title">Sources</h2>
            {sources.length === 0 ? (
              <p className="v2-dim">No cited sources for this analysis.</p>
            ) : (
              <ul className="nw-detail__sources">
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
            <p className="nw-detail__note">Sources are model-cited and may be imperfect — verify before trading.</p>
          </GlassCard>
        </>
      ) : (
        <GlassCard className="nw-detail__card">
          <h2 className="nw-detail__section-title">Analysis</h2>
          {event.prediction_rationale ? (
            <p className="nw-detail__prose">{event.prediction_rationale}</p>
          ) : event.prediction ? (
            <p className="v2-dim">Short rationale pending</p>
          ) : (
            <p className="v2-dim">No prediction yet for this event.</p>
          )}
          {event.prediction ? (
            <p className="nw-detail__note">Full analysis generating… Check back after the next Finhub Intelligent run.</p>
          ) : null}
        </GlassCard>
      )}

      <p className="nw-detail__disclaimer">
        <strong>Prediction notice:</strong> Finhub Intelligent estimates are based only on currently available sources and macro data. Actual releases can differ sharply and trading carries risk — use for informational reference only, not financial advice.
      </p>
    </div>
  );
}