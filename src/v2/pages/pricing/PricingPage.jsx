import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCheck, LuChevronDown, LuX } from 'react-icons/lu';
import { fetchPlans } from '../../../api/plans';
import { useAuth } from '../../../context/AuthContext';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  COMPARISON_ROWS, DEFAULT_INTERVAL, DEFAULT_PLANS, INTERVALS, PLAN_TAGLINES, STAT_ROWS,
  comparisonCell, highlightLines, planPricing, plansFromRows, statValue, yearlySavingsLabel, yearlySavingsPct,
} from '../../../lib/pricing';
import { planAction } from '../../../lib/billingView';
import CheckoutModal from './CheckoutModal';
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
    a: 'Yearly is about two months free compared with paying monthly.',
  },
  {
    q: 'Can I change plans later?',
    a: 'Yes. Upgrading or moving down does not delete your trades or accounts. If you are over a limit after moving down, you keep what you have and just cannot add more.',
  },
  {
    q: 'How do I pay?',
    a: 'With KHQR: scan the code with ABA or any Cambodian bank app. A plan lasts one month or one year. To renew, pay again; paying early adds the time on top. When you upgrade, the unused time on your current plan comes off the price.',
  },
];

function PlanButton({ action, plan, featured, onBuy, onRetry }) {
  const tone = featured ? 'v2-btn--primary' : 'v2-btn--ghost';
  switch (action) {
    case 'loading':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Loading…</span>;
    case 'unknown':
      return (
        <button type="button" className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" onClick={onRetry}>
          Couldn't load your plan. Retry
        </button>
      );
    case 'team':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta prc-cta--note" aria-disabled="true">Set up by our team — contact us to change it</span>;
    case 'signup':
      return (
        <Link className={`v2-btn ${tone} v2-btn--lg prc-cta`} to={`${V2_BASE}/login?mode=signup`}>
          {plan.cents === 0 ? 'Start free' : 'Get started'}
        </Link>
      );
    case 'current':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Current plan</span>;
    case 'included':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Included</span>;
    case 'renew':
      return <button type="button" className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" onClick={onBuy}>Renew {plan.name}</button>;
    default:
      return <button type="button" className={`v2-btn ${tone} v2-btn--lg prc-cta`} onClick={onBuy}>Upgrade to {plan.name}</button>;
  }
}

function Cell({ value }) {
  if (value === true) return <LuCheck className="prc-yes" aria-label="Included" />;
  if (value === false) return <LuX className="prc-no" aria-label="Not included" />;
  return <span className="num">{value}</span>;
}

/** Public pricing page: one panel with a column per plan, big headline numbers, an expandable comparison and a short FAQ. */
export default function PricingPage() {
  const { isAuthenticated } = useAuth();
  const { entitlements, loading: planLoading, failed: planFailed, refresh } = useEntitlements();
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  const [interval, setInterval] = useState(DEFAULT_INTERVAL);
  const [showAll, setShowAll] = useState(false);
  const [checkout, setCheckout] = useState(null);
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
  // Never offer to sell before the user's plan is known (still loading, or the load failed).
  let planState = 'known';
  if (isAuthenticated && planLoading) planState = 'loading';
  else if (isAuthenticated && (planFailed || !entitlements.managed)) planState = 'unknown';
  const yearly = interval === 'year';

  return (
    <div className="prc">
      <header className="prc-head">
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

              <PlanButton
                action={planAction({ signedIn: isAuthenticated, plan, currentKey, plans, periodEnd: entitlements.periodEnd, planState })}
                plan={plan}
                featured={featured}
                onBuy={() => setCheckout({ plan, interval })}
                onRetry={refresh}
              />

              <dl className="prc-stats">
                {STAT_ROWS.map((row) => (
                  <div key={row.key} className="prc-stat">
                    <dt>{row.label}</dt>
                    <dd className="num">{statValue(plan, row.key)}</dd>
                  </div>
                ))}
              </dl>

              <ul className="prc-list">
                {highlightLines(plan).map((line) => (
                  <li key={line}>
                    <LuCheck className="prc-yes" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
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

      {checkout ? <CheckoutModal plan={checkout.plan} interval={checkout.interval} onClose={() => setCheckout(null)} /> : null}
    </div>
  );
}
