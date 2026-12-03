import { useId } from 'react';
import { LuCheck, LuMinus } from 'react-icons/lu';
import {
  MOCK_CALENDAR,
  MOCK_CALENDAR_MONTH,
  MOCK_CHECKLIST,
  MOCK_HERO_KPIS,
  MOCK_STATS,
  MOCK_TRADES,
  SIAC_MOCK_RULES,
} from '../../../lib/landingContent';
import Badge from '../../ui/Badge';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function MockJournal() {
  return (
    <div className="v2-glass ld-mock" aria-hidden="true">
      <div className="ld-mock__head">Recent trades <Badge>Live</Badge></div>
      {MOCK_TRADES.map((t) => (
        <div key={t.sym} className="ld-mock__row">
          <div>
            <div className="ld-mock__sym">{t.sym}</div>
            <div className="ld-mock__meta">London session</div>
          </div>
          <div className="ld-mock__right">
            <div className="ld-tone num" data-tone={t.res === 'win' ? 'good' : 'bad'}>{t.pnl}</div>
            <div className="ld-mock__meta">{t.r}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MockAnalytics() {
  // Each SVG gradient on the page needs its own id.
  const gradientId = useId();
  return (
    <div className="v2-glass ld-mock" aria-hidden="true">
      <div className="ld-stats3">
        {MOCK_STATS.map((s) => (
          <div key={s.l} className="ld-stat">
            <div className="ld-stat__l">{s.l}</div>
            <div className="ld-stat__v ld-tone num" data-tone={s.tone}>{s.v}</div>
          </div>
        ))}
      </div>
      <div className="ld-spark">
        <div className="ld-stat__l">Equity curve</div>
        <svg viewBox="0 0 280 80" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 60 L40 55 L80 48 L120 52 L160 35 L200 30 L240 22 L280 15 L280 80 L0 80 Z" fill={`url(#${gradientId})`} />
          <path d="M0 60 L40 55 L80 48 L120 52 L160 35 L200 30 L240 22 L280 15" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

export function MockCalendar() {
  return (
    <div className="v2-glass ld-mock" aria-hidden="true">
      <div className="ld-mock__head">{MOCK_CALENDAR_MONTH} <span className="ld-tone" data-tone="good">+$840 month</span></div>
      <div className="ld-cal">
        {DOW.map((d, i) => <span key={`${d}-${i}`} className="ld-cal__dow">{d}</span>)}
        {MOCK_CALENDAR.map((c, i) => (
          <span key={i} className="ld-cal__day" data-tone={c.tone || undefined}>{c.day}</span>
        ))}
      </div>
    </div>
  );
}

export function MockChecklist() {
  return (
    <div className="v2-glass ld-mock" aria-hidden="true">
      <div className="ld-mock__head">
        Pre-session checklist
        <span className="ld-tone" data-tone="accent">{MOCK_CHECKLIST.done} / {MOCK_CHECKLIST.items.length}</span>
      </div>
      {MOCK_CHECKLIST.items.map((item, i) => (
        <div key={item} className="ld-check" data-done={i < MOCK_CHECKLIST.done || undefined}>
          <span className="ld-check__box">{i < MOCK_CHECKLIST.done ? <LuCheck /> : null}</span>
          <span>{item}</span>
        </div>
      ))}
    </div>
  );
}

const HERO_CURVE = 'M0 150 L30 144 L60 148 L90 132 L120 136 L150 118 L180 122 L210 104 L240 110 L270 90 L300 96 L330 78 L360 70 L390 76 L420 56 L450 48 L480 52 L510 34 L540 26';

/**
 * Hero product preview, drawn with the live theme (so it follows light / dark and uses the same
 * profit / loss colours as the app) from sample data. One image to assistive tech.
 */
export function MockHero() {
  const gradientId = useId();
  return (
    <div className="v2-glass ld-hero-mock" role="img" aria-label="Preview of the journal overview: net PnL, win rate, profit factor, equity curve and recent trades (sample data)">
      <div className="ld-hero-mock__bar" aria-hidden="true">
        <span className="ld-hero-mock__dots"><i /><i /><i /></span>
        <span>Overview · All accounts</span>
      </div>
      <div className="ld-hero-mock__body" aria-hidden="true">
        <div className="ld-hero-mock__kpis">
          {MOCK_HERO_KPIS.map((k) => (
            <div key={k.l} className="ld-stat">
              <div className="ld-stat__l">{k.l}</div>
              <div className="ld-stat__v ld-tone num" data-tone={k.tone}>{k.v}</div>
              <div className="ld-mock__meta">{k.sub}</div>
            </div>
          ))}
        </div>
        <div className="ld-hero-mock__main">
          <div className="ld-spark ld-hero-mock__curve">
            <div className="ld-mock__head">
              <span className="ld-stat__l">Equity curve</span>
              <span className="ld-tone num" data-tone="good">{MOCK_HERO_KPIS[0].v}</span>
            </div>
            <svg viewBox="0 0 540 170" preserveAspectRatio="none">
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--good)" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="var(--good)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={`${HERO_CURVE} L540 170 L0 170 Z`} fill={`url(#${gradientId})`} />
              <path d={HERO_CURVE} fill="none" stroke="var(--good)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="ld-hero-mock__trades">
            <div className="ld-stat__l">Recent trades</div>
            {MOCK_TRADES.map((t) => (
              <div key={t.sym} className="ld-mock__row">
                <div>
                  <div className="ld-mock__sym">{t.sym}</div>
                  <div className="ld-mock__meta">{t.r}</div>
                </div>
                <div className="ld-tone num" data-tone={t.res === 'win' ? 'good' : 'bad'}>{t.pnl}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const MOCKS = { journal: MockJournal, analytics: MockAnalytics, calendar: MockCalendar, checklist: MockChecklist };

export function FeatureMock({ type }) {
  const Mock = MOCKS[type];
  return Mock ? <Mock /> : null;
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
