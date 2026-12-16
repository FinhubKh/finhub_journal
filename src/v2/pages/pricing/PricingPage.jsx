import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCheck, LuMinus } from 'react-icons/lu';
import { fetchPlans } from '../../../api/plans';
import { useAuth } from '../../../context/AuthContext';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  COMPARISON_ROWS, DEFAULT_INTERVAL, DEFAULT_PLANS, INTERVALS, PLAN_TAGLINES, UPGRADE_CONTACT_URL,
  cardLine, comparisonCell, planPricing, plansFromRows, yearlySavingsPct,
} from '../../../lib/pricing';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import './pricing.css';

const FEATURED = 'pro';

const FAQ = [
  {
    q: 'Is the Basic plan really free?',
    a: 'Yes. Basic is free with no time limit: the journal, calendar, heatmap, equity curve, Trade Terminal and full trade history.',
  },
  {
    q: 'What does yearly billing save?',
    a: 'Yearly is two months free: you pay for ten months and use twelve.',
  },
  {
    q: 'Can I change plans later?',
    a: 'Yes. Upgrading or moving down does not delete your trades or accounts. If you are over a limit after moving down, you keep what you have and just cannot add more.',
  },
  {
    q: 'How do I pay?',
    a: 'Online checkout is coming soon. Until then, upgrades are arranged with the team directly.',
  },
];

function PlanButton({ plan, current, signedIn }) {
  if (signedIn && current) {
    return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Current plan</span>;
  }
  if (!signedIn) {
    return (
      <Link className={`v2-btn v2-btn--lg prc-cta ${plan.key === FEATURED ? 'v2-btn--primary' : 'v2-btn--ghost'}`} to={`${V2_BASE}/login?mode=signup`}>
        Get started
      </Link>
    );
  }
  if (plan.cents === 0) {
    return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Included</span>;
  }
  if (UPGRADE_CONTACT_URL) {
    return (
      <a className="v2-btn v2-btn--primary v2-btn--lg prc-cta" href={UPGRADE_CONTACT_URL} target="_blank" rel="noreferrer">
        Contact us to upgrade
      </a>
    );
  }
  return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Upgrade: coming soon</span>;
}

function Cell({ value }) {
  if (value === true) return <LuCheck className="prc-yes" aria-label="Included" />;
  if (value === false) return <LuMinus className="prc-no" aria-label="Not included" />;
  return <span className="num">{value}</span>;
}

/** Public pricing page: plan cards, a comparison table and a short FAQ. Plan data comes from the `plans` table. */
export default function PricingPage() {
  const { isAuthenticated } = useAuth();
  const { entitlements } = useEntitlements();
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  const [interval, setInterval] = useState(DEFAULT_INTERVAL);

  useEffect(() => {
    let cancelled = false;
    fetchPlans()
      .then((rows) => { if (!cancelled) setPlans(plansFromRows(rows)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const savings = yearlySavingsPct(plans);
  const options = INTERVALS.map((o) => (o.id === 'year' && savings > 0 ? { ...o, label: `Yearly · save ${savings}%` } : o));
  const currentKey = isAuthenticated && entitlements.managed ? entitlements.planKey : null;

  return (
    <div className="prc">
      <header className="prc-head">
        <h1 className="prc-head__title">Choose your plan</h1>
        <p className="prc-head__sub">Start free. Upgrade when you need more accounts and the full AI Advisor.</p>
        <Seg label="Billing period" options={options} value={interval} onChange={setInterval} />
      </header>

      <div className="prc-grid">
        {plans.map((plan) => {
          const price = planPricing(plan, interval);
          const featured = plan.key === FEATURED;
          return (
            <GlassCard key={plan.key} as="article" className={`prc-card${featured ? ' prc-card--featured' : ''}`} aria-label={`${plan.name} plan`}>
              <div className="prc-card__top">
                <h2 className="prc-card__name">{plan.name}</h2>
                {featured ? <Badge tone="accent">Most popular</Badge> : null}
              </div>
              <p className="prc-card__tag">{PLAN_TAGLINES[plan.key] || ''}</p>
              <div className="prc-price">
                <span className="prc-price__now num">{price.priceLabel}</span>
                {price.unit ? <span className="prc-price__unit">{price.unit}</span> : null}
              </div>
              <p className="prc-price__sub">
                {price.listLabel ? <s className="prc-price__list">{price.listLabel}</s> : null}
                {price.discountPct ? <Badge tone="good">{`${price.discountPct}% off`}</Badge> : null}
                {price.perMonthLabel ? <span>{price.perMonthLabel}</span> : null}
              </p>
              <PlanButton plan={plan} current={currentKey === plan.key} signedIn={isAuthenticated} />
              <ul className="prc-list">
                {COMPARISON_ROWS.map((row) => {
                  const line = cardLine(row, plan);
                  if (!line || row.key === 'history' || row.key === 'calendar') return null;
                  return (
                    <li key={row.key}>
                      <LuCheck className="prc-yes" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  );
                })}
              </ul>
            </GlassCard>
          );
        })}
      </div>

      <GlassCard className="prc-compare" title="Compare plans">
        <div className="prc-scroll">
          <table className="prc-table">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Feature</span></th>
                {plans.map((p) => <th key={p.key} scope="col">{p.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {plans.map((p) => <td key={p.key}><Cell value={comparisonCell(row, p)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <GlassCard className="prc-faq" title="Questions">
        <dl>
          {FAQ.map((item) => (
            <div key={item.q} className="prc-faq__item">
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>
    </div>
  );
}
