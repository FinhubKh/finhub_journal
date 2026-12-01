import { useEffect, useState } from 'react';
import { fetchPredictionScorecardEvents } from '../../../api/markets';
import { summarizePredictionScorecard } from '../../../lib/economicCalendar';

function pct(rate) {
  if (rate == null) return '—';
  return `${Math.round(rate * 100)}%`;
}

/** Compact hit-rate strip for Finhub Intelligent vs published actuals. */
export default function PredictionScorecard() {
  const [card, setCard] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchPredictionScorecardEvents()
      .then((rows) => {
        if (!cancelled) setCard(summarizePredictionScorecard(rows));
      })
      .catch(() => {
        if (!cancelled) setCard(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!card || card.scored < 5) return null;

  return (
    <div className="nw-score" role="status" aria-label="Finhub Intelligent hit rate">
      <span className="nw-score__label">Finhub Intelligent · last ~90 days</span>
      <span className="nw-score__stat">
        <strong>{pct(card.hitRate)}</strong>
        {` hit rate (${card.hits}/${card.scored})`}
      </span>
      {card.highScored >= 3 ? (
        <span className="nw-score__stat">
          High impact: <strong>{pct(card.highHitRate)}</strong>
          {` (${card.highHits}/${card.highScored})`}
        </span>
      ) : null}
    </div>
  );
}
