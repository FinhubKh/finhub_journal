import { sessionLabel } from './tradeLogView.js';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function bestKey(totals) {
  let key = null;
  let best = 0;
  for (const [k, pnl] of Object.entries(totals)) {
    if (pnl > best) {
      best = pnl;
      key = k;
    }
  }
  return key;
}

/**
 * Most profitable weekday / session / year / month. '—' when none is profitable.
 * `daily`: [{ date: 'YYYY-MM-DD', pnl }]; `sessions`: [{ name, pnl }].
 */
export function computeHighlights({ daily = [], sessions = [] } = {}) {
  const days = {};
  const years = {};
  const months = {};
  for (const d of daily || []) {
    if (!d?.date) continue;
    const pnl = Number(d.pnl) || 0;
    const weekday = new Date(`${d.date}T12:00:00Z`).getUTCDay();
    days[weekday] = (days[weekday] || 0) + pnl;
    const year = d.date.slice(0, 4);
    const month = d.date.slice(0, 7);
    years[year] = (years[year] || 0) + pnl;
    months[month] = (months[month] || 0) + pnl;
  }

  const sessionTotals = {};
  for (const s of sessions || []) {
    const name = String(s?.name ?? '');
    if (!name) continue;
    sessionTotals[name] = Number(s.pnl) || 0;
  }

  const day = bestKey(days);
  const session = bestKey(sessionTotals);
  const year = bestKey(years);
  const month = bestKey(months);

  let bestMonth = '—';
  if (month) {
    const [yy, mm] = month.split('-').map((n) => parseInt(n, 10));
    bestMonth = new Date(Date.UTC(yy, mm - 1, 1))
      .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  return {
    bestDay: day != null ? DAYS_OF_WEEK[Number(day)] : '—',
    bestSession: session ? sessionLabel(session) : '—',
    bestYear: year || '—',
    bestMonth,
  };
}
