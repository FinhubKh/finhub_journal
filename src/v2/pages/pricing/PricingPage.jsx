import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCheck, LuChevronDown, LuX } from 'react-icons/lu';
import { fetchPlans } from '../../../api/plans';
import { useAuth } from '../../../context/AuthContext';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  COMPARISON_ROWS, DEFAULT_INTERVAL, DEFAULT_PLANS, HIGHLIGHT_FEATURES, INTERVALS, PLAN_TAGLINES, STAT_ROWS,
  UPGRADE_CONTACT_URL, comparisonCell, hasHighlight, planPricing, plansFromRows, statValue, yearlySavingsLabel, yearlySavingsPct,
} from '../../../lib/pricing';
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
      <Link className="v2-btn v2-btn--primary v2-btn--lg prc-cta" to={`${V2_BASE}/login?mode=signup`}>
        {plan.cents === 0 ? 'Start free' : 'Get started'}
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
  if (value === false) return <LuX className="prc-no" aria-label="Not included" />;
  return <span className="num">{value}</span>;
}

/** Public pricing page: one panel with a column per plan, big headline numbers, an expandable comparison and a short FAQ. */
export default function PricingPage() {
  const { isAuthenticated } = useAuth();
  const { entitlements } = useEntitlements();
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  const [interval, setInterval] = useState(DEFAULT_INTERVAL);
  const [showAll, setShowAll] = useState(false);
  const tableId = useId();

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
  const yearly = interval === 'year';

  return (
    <div className="prc">
      <header className="prc-head">
        <p className="prc-head__eyebrow">Pricing</p>
        <h1 className="prc-head__title">Free, until you’re ready</h1>
        <p className="prc-head__sub">Journal every trade on Basic. Upgrade for more accounts, more AI analyses and the full AI Advisor.</p>
        <Seg label="Billing period" options={options} value={interval} onChange={setInterval} />
      </header>

      <section className="v2-glass prc-panel" aria-label="Plans">
        {plans.map((plan) => {
          const price = planPricing(plan, interval);
          const featured = plan.key === FEATURED;
          const saving = yearly ? yearlySavingsLabel(plan) : null;
          return (
            <article key={plan.key} className={`prc-plan${featured ? ' prc-plan--featured' : ''}`} aria-label={`${plan.name} plan`}>
              {featured ? <span className="prc-pill">Most popular</span> : null}
              <h2 className="prc-plan__name">{plan.name}</h2>
              <p className="prc-plan__tag">{PLAN_TAGLINES[plan.key] || ''}</p>

              <div className="prc-price">
                <span className="prc-price__now num">{price.priceLabel}</span>
                {price.unit ? <span className="prc-price__unit">{price.unit}</span> : null}
              </div>
              <p className="prc-price__sub">
                {price.free ? 'Free forever' : price.perMonthLabel ? `${price.perMonthLabel}, billed yearly` : 'billed monthly'}
              </p>
              <p className="prc-price__save">{saving || ' '}</p>

              <PlanButton plan={plan} current={currentKey === plan.key} signedIn={isAuthenticated} />

              <dl className="prc-stats">
                {STAT_ROWS.map((row) => (
                  <div key={row.key} className="prc-stat">
                    <dt>{row.label}</dt>
                    <dd className="num">{statValue(plan, row.key)}</dd>
                  </div>
                ))}
              </dl>

              <ul className="prc-list">
                {HIGHLIGHT_FEATURES.map((f) => {
                  const on = hasHighlight(plan, f);
                  return (
                    <li key={f.label} className={on ? '' : 'is-off'}>
                      {on ? <LuCheck className="prc-yes" aria-hidden="true" /> : <LuX className="prc-no" aria-hidden="true" />}
                      <span>{f.label}</span>
                      {on ? null : <span className="sr-only"> (not included)</span>}
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </section>

      <div className="prc-more">
        <button type="button" className="v2-btn v2-btn--ghost" aria-expanded={showAll} aria-controls={tableId} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Hide all features' : 'Compare all features'}
          <LuChevronDown className={`prc-more__icon${showAll ? ' is-open' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <section id={tableId} className="v2-glass prc-compare" hidden={!showAll} aria-label="Compare plans">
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
      </section>

      <section className="prc-faq" aria-label="Questions">
        <h2 className="prc-faq__title">Questions</h2>
        <dl>
          {FAQ.map((item) => (
            <div key={item.q} className="prc-faq__item">
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
