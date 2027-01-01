import { LuCheck, LuMinus } from 'react-icons/lu';
import { SIAC_MOCK_RULES } from '../../../lib/landingContent';
import Badge from '../../ui/Badge';

const SHOTS = {
  journal: {
    src: '/image/dashboard-log.png',
    webp: '/image/dashboard-log.webp',
    alt: 'Finhub Desk trade history with filters, R-multiples, PnL and session for each closed trade',
    w: 1600,
    h: 1022,
  },
  analytics: {
    src: '/image/dashboard-heatmap.png',
    webp: '/image/dashboard-heatmap.webp',
    alt: 'Finhub Desk monthly heatmap showing green months, average PnL and best and worst months',
    w: 1600,
    h: 576,
  },
  calendar: {
    src: '/image/dashboard-calendar.png',
    webp: '/image/dashboard-calendar.webp',
    alt: 'Finhub Desk December calendar with daily PnL, trade counts and weekly totals',
    w: 1600,
    h: 1022,
  },
  share: {
    src: '/image/dashboard-share-card.png',
    webp: '/image/dashboard-share-card.webp',
    alt: 'Finhub Desk share-month dialog with a PnL card showing December return, win rate and calendar strip',
    w: 1600,
    h: 1022,
  },
  public: {
    src: '/image/dashboard-share-page.png',
    webp: '/image/dashboard-share-page.webp',
    alt: 'Public Finhub Desk share page for a published account with equity curve, win rate and copy-link button',
    w: 1600,
    h: 1022,
  },
};

function FeatureShot({ shot }) {
  return (
    <div className="v2-glass ld-shot">
      <picture>
        <source srcSet={shot.webp} type="image/webp" />
        <img
          className="ld-shot__img"
          src={shot.src}
          alt={shot.alt}
          width={shot.w}
          height={shot.h}
          loading="lazy"
          decoding="async"
        />
      </picture>
    </div>
  );
}

export function FeatureMock({ type }) {
  const shot = SHOTS[type];
  return shot ? <FeatureShot shot={shot} /> : null;
}

/**
 * Hero product preview: a real signed-in journal overview.
 */
export function MockHero() {
  return (
    <div className="v2-glass ld-hero-mock">
      <picture>
        <source srcSet="/image/dashboard-overview.webp" type="image/webp" />
        <img
          className="ld-hero-mock__img"
          src="/image/dashboard-overview.png"
          alt="Finhub Desk overview with account balance, trade PnL, equity curve, win rate and risk stats"
          width="1600"
          height="1022"
        />
      </picture>
    </div>
  );
}

/** Sample SIAC eligibility card. Real content (not aria-hidden): it explains the rules. */
export function MockSiacCard() {
  const passed = SIAC_MOCK_RULES.filter((r) => r.pass).length;
  return (
    <div className="v2-glass ld-mock">
      <div className="ld-mock__head">
        <div>
          <div className="ld-stat__l">Eligibility preview</div>
          <div>Master track · sample account</div>
        </div>
        <Badge>{passed}/{SIAC_MOCK_RULES.length}</Badge>
      </div>
      <ul className="ld-rules" aria-label="Sample SIAC rules">
        {SIAC_MOCK_RULES.map((rule) => (
          <li key={rule.label} className="ld-rule" data-pass={rule.pass || undefined}>
            <span className="ld-rule__name">
              <span className="ld-rule__mark" aria-hidden="true">{rule.pass ? <LuCheck /> : <LuMinus />}</span>
              <span>{rule.label}<span className="sr-only">{rule.pass ? ' (met)' : ' (open)'}</span></span>
            </span>
            <span className="ld-rule__val"><b>{rule.actual}</b> / {rule.limit}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
