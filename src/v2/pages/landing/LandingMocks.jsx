import { useId } from 'react';
import { LuCheck, LuMinus } from 'react-icons/lu';
import { MOCK_CALENDAR, MOCK_CHECKLIST, MOCK_STATS, MOCK_TRADES, SIAC_MOCK_RULES } from '../../../lib/landingContent';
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
  // MockAnalytics renders twice on the page, so each copy needs its own gradient id.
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
      <div className="ld-mock__head">March 2026 <span className="ld-tone" data-tone="good">+$840 month</span></div>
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
