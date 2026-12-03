/**
 * Landing page copy, sample data and call-to-action rules, shared by the classic
 * (src/pages/LandingPage.jsx) and the v2 (src/v2/pages/landing) landing pages.
 * Internal paths use the key `path` (relative to the app base); callers prefix them
 * with appPath() / V2_BASE.
 */
import { SIAC_ENABLED } from './siacView.js';

// Page order. #install keeps its id (old links) but the section says "nothing to install".
const ALL_NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#siac', label: 'SIAC' },
  { href: '#install', label: 'MT5 sync' },
  { href: '#leaderboard', label: 'Leaderboard' },
  { href: '#faq', label: 'FAQ' },
];

export const NAV_LINKS = SIAC_ENABLED
  ? ALL_NAV_LINKS
  : ALL_NAV_LINKS.filter((l) => l.href !== '#siac');

export const SIAC_STEPS = [
  {
    n: '01',
    title: 'Know SIAC',
    desc: 'Cambodia’s securities investors association — education and representation for trading, including forex and digital assets.',
  },
  {
    n: '02',
    title: 'Track Master or EA',
    desc: 'Pick a track on each journal account. Shared capital rules; one extra check per track.',
  },
  {
    n: '03',
    title: 'Auto-check from history',
    desc: 'Trades and equity feed the checklist. Status: Eligible, Open items, or Building history.',
  },
];

export const SIAC_MOCK_RULES = [
  { label: 'Trading history ≥ 6 months', pass: true, actual: '214 days', limit: '182 days' },
  { label: 'Max daily loss ≤ 1%', pass: true, actual: '0.62%', limit: '1.00%' },
  { label: 'Max overall loss ≤ 10%', pass: true, actual: '4.10%', limit: '10.00%' },
  { label: 'Max drawdown ≤ 10%', pass: true, actual: '7.40%', limit: '10.00%' },
  { label: 'Risk per trade ≤ 1%', pass: true, actual: '0 breaches', limit: '0 breaches' },
  { label: 'Losing streak control (no 3+)', pass: false, actual: '3+ streak found', limit: 'No 3+ streak' },
];

/** Used only by the retired classic landing page (src/pages/LandingPage.jsx). */
export const PLATFORM_TOOLS = [
  { title: 'Automated journaling', desc: 'Sync MT5 trades on terminal start. No manual copy-paste.' },
  { title: 'Deep analytics', desc: 'Win rate, profit factor, expectancy, and R-multiple in one view.' },
  { title: 'Session discipline', desc: 'Pre-trade checklist keeps your process consistent every day.' },
  { title: 'Calendar review', desc: 'See winning and losing days at a glance across months and years.' },
];

export const FEATURE_SECTIONS = [
  {
    id: 'journal',
    tag: 'Trade log',
    title: 'Log every trade with context that actually matters',
    desc: 'Capture result, R-multiple, session, and notes in seconds. Filter by account, date, or setup so reviews stay focused.',
    bullets: ['Manual logging with smart defaults', 'Account-level filtering', 'Edit and review any past trade'],
    mock: 'journal',
  },
  {
    id: 'analytics',
    tag: 'Analytics',
    title: 'See what is driving profits and what is costing you',
    desc: 'Equity curve, breakdown by pair and session, and overview tiles update as soon as trades are logged or synced.',
    bullets: ['Equity curve in $ or R', 'Breakdown pie charts', 'Win rate, PF, and expectancy'],
    mock: 'analytics',
    reverse: true,
  },
  {
    id: 'calendar',
    tag: 'Calendar',
    title: 'Spot your best days and worst habits at a glance',
    desc: 'Monthly and yearly calendar views color-code PnL so you can see streaks, drawdown periods, and consistency over time.',
    bullets: ['Daily PnL on each cell', 'Month and year toggle', 'Session summary stats'],
    mock: 'calendar',
  },
  {
    id: 'checklist',
    tag: 'Checklist',
    title: 'Run your process before every session',
    desc: 'Custom checklist steps you define once and run every day. Build the discipline habit without opening another app.',
    bullets: ['Fully custom steps', 'Progress tracking per session', 'Stays synced across devices'],
    mock: 'checklist',
    reverse: true,
  },
];

/** Used only by the retired classic landing page (src/pages/LandingPage.jsx). */
export const STEPS = [
  { n: '01', title: 'Create your account', desc: 'Sign up free and set your display name and checklist steps.' },
  { n: '02', title: 'Log or sync trades', desc: 'Add trades manually or connect MT4 / MT5 with your read-only investor password to import closed history automatically.' },
  { n: '03', title: 'Review and improve', desc: 'Use overview, calendar, and breakdown reports to refine your edge every week.' },
];

export const INSTALL_STEPS = [
  {
    n: '01',
    title: 'Create your free account',
    desc: 'Sign up in under a minute — no card, no download.',
  },
  {
    n: '02',
    title: 'Add your trading account',
    desc: 'Under Accounts, choose MT4 or MT5, pick your broker and server, and name the account.',
  },
  {
    n: '03',
    title: 'Enter your investor password',
    desc: 'Use the read-only investor password from your broker (not the master password). We encrypt it before storing it.',
  },
  {
    n: '04',
    title: 'Trades sync automatically',
    desc: 'Your full closed-trade history imports on the first sync, then stays up to date every few hours — even with your PC off.',
  },
];

// Most-asked worry first: is it safe to hand over a MetaTrader password?
const ALL_FAQS = [
  { q: 'Is the investor password safe to share?', a: 'The investor password is read-only by design: it can view history but can never place, modify or close trades or withdraw funds. We encrypt it before storing it, and you can disconnect it anytime.' },
  { q: 'How does MetaTrader sync work?', a: 'Add your MT4 or MT5 account and enter its investor (read-only) password. We import your full closed-trade history, then keep it updated automatically every few hours — nothing to install, and your PC can be off.' },
  { q: 'Is FinhubKH Journal free?', a: 'Yes. Create an account and start journaling at no cost. Your data is private to your account.' },
  { q: 'Can I use multiple accounts?', a: 'Yes. Add each MT4 or MT5 account with its own investor password and filter the journal by account.' },
  { q: 'Is my data shared publicly?', a: 'By default, no — trades and stats are private. If you publish a trading account in Settings, anyone with the share link can view that account’s stats and trade history (notes stay private), and it may appear on the public leaderboard. You can unpublish or regenerate the link anytime.' },
  { q: 'What is SIAC?', a: 'SIAC is the Securities Investors Association of Cambodia — an association focused on securities trading education (including forex and digital assets), member representation, and collaboration with regulators such as SERC. Learn more at siac.org.kh.' },
  { q: 'What is SIAC Eligibility in the journal?', a: 'FinhubKH Journal auto-checks Master or EA capital-protection rules from your trade history — history length, daily and overall loss, drawdown, risk per trade, plus streak control (Master) or a performance report (EA). Status shows Eligible, Open items, or Building history.' },
];

export const FAQS = SIAC_ENABLED
  ? ALL_FAQS
  : ALL_FAQS.filter((f) => !f.q.includes('SIAC'));

/** Short trust line under the hero buttons: the answer to the investor-password worry. */
export const HERO_TRUST = ['Read-only investor password', 'Encrypted before storage', 'Cannot place trades'];

const ALL_TICKER_ITEMS = ['MT5 auto-sync', 'SIAC Cambodia', 'Pre-trade checklist', 'Equity analytics', 'Multi-account', 'CSV export'];

export const TICKER_ITEMS = SIAC_ENABLED
  ? ALL_TICKER_ITEMS
  : ALL_TICKER_ITEMS.filter((t) => !t.includes('SIAC'));

/** Used only by the retired classic landing page (src/pages/LandingPage.jsx). */
export const STAT_TILES = [
  { v: '58%', l: 'Avg win rate tracked' },
  { v: '1.7x', l: 'Profit factor visibility' },
  { v: 'R', l: 'Multiples on every trade' },
  { v: '24/7', l: 'Sync across devices' },
];

/** Sample data for the decorative product mocks (no real user data). */
export const MOCK_TRADES = [
  { sym: 'XAUUSD', r: '+2.0R', pnl: '+$240', res: 'win' },
  { sym: 'NAS100', r: '-1.0R', pnl: '-$120', res: 'loss' },
  { sym: 'EURUSD', r: '+1.5R', pnl: '+$180', res: 'win' },
];

/** KPI tiles of the hero preview (sample numbers, not a real account). */
export const MOCK_HERO_KPIS = [
  { l: 'Net PnL', v: '+$4,218.60', sub: '212 closed trades', tone: 'good' },
  { l: 'Win rate', v: '58%', sub: '123W · 89L', tone: 'accent' },
  { l: 'Profit factor', v: '1.84', sub: 'Gross wins ÷ losses', tone: 'neutral' },
  { l: 'Avg R', v: '+0.42R', sub: 'Per trade', tone: 'good' },
];

export const MOCK_STATS = [
  { l: 'Net PnL', v: '+$1,240', tone: 'good' },
  { l: 'Win rate', v: '62%', tone: 'accent' },
  { l: 'Profit factor', v: '1.84', tone: 'neutral' },
];

export const MOCK_CALENDAR_MONTH = 'June 2026';

/**
 * June 2026 sample, Monday-first (June 1 is a Monday, so no leading blanks): days 1–21.
 * Weekends have no trades (FX is closed). tone: 'win' | 'loss' | 'win-soft' | 'loss-soft' | 'flat' | null.
 */
const CAL_TONES = [
  'win', 'loss', 'win', 'win-soft', 'loss-soft', null, null,
  'win', 'flat', 'win', 'loss', 'win', null, null,
  'win-soft', 'win', 'loss-soft', 'win', 'win', null, null,
];
export const MOCK_CALENDAR = CAL_TONES.map((tone, i) => ({ day: String(i + 1), tone }));

export const MOCK_CHECKLIST = {
  items: ['Market structure confirmed', 'Risk defined (1R)', 'News checked', 'Entry plan written'],
  done: 3,
};

/**
 * Where each landing call to action goes (path relative to the app base) and its label.
 * `secondary` marks the outline / ghost button of a pair.
 */
export function landingCtas({ isAuthenticated, isAdmin }) {
  if (!isAuthenticated) {
    return {
      header: [
        { path: '/login', label: 'Sign in', secondary: true },
        { path: '/login?mode=signup', label: 'Get started' },
      ],
      hero: [
        { path: '/login?mode=signup', label: 'Start for free' },
        { path: '/login', label: 'Sign in', secondary: true },
      ],
      install: { path: '/login?mode=signup', label: 'Sign up free' },
      final: { path: '/login?mode=signup', label: 'Get started free' },
    };
  }
  const home = isAdmin ? '/admin' : '/dashboard';
  return {
    // Admins get both: the console first, the trader journal as the outline button.
    header: isAdmin
      ? [
          { path: '/dashboard', label: 'Open Journal', secondary: true },
          { path: '/admin', label: 'Open Admin' },
        ]
      : [{ path: home, label: 'Open Journal' }],
    hero: isAdmin
      ? [
          { path: '/admin', label: 'Open Admin' },
          { path: '/dashboard', label: 'Open Journal', secondary: true },
        ]
      : [{ path: home, label: 'Go to Journal' }],
    install: isAdmin
      ? { path: '/admin', label: 'Open Admin' }
      : { path: '/dashboard/accounts?add=1', label: 'Connect MetaTrader' },
    final: { path: home, label: isAdmin ? 'Open Admin Panel' : 'Open your journal' },
  };
}
