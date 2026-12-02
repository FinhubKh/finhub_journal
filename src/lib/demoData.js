/**
 * Sample journal data for admins: a "Demo" account plus ~120 believable trades, so the trader
 * dashboard has something to show. Pure and deterministic for a given `now`, so it is testable.
 */

export const DEMO_ACCOUNT_NAME = 'Demo (sample data)';
export const DEMO_TRADE_COUNT = 120;
const DEMO_STARTING_BALANCE = 10000;
const RISK_USD = 50;

const SYMBOLS = [
  { symbol: 'XAUUSD', price: 2650, move: 12, decimals: 2 },
  { symbol: 'EURUSD', price: 1.085, move: 0.0045, decimals: 5 },
  { symbol: 'GBPUSD', price: 1.27, move: 0.006, decimals: 5 },
  { symbol: 'US30', price: 43000, move: 180, decimals: 1 },
];
const SESSIONS = [
  { session: 'asian', hour: 2 },
  { session: 'london', hour: 8 },
  { session: 'ny', hour: 14 },
];
const NOTES = ['Followed the plan', 'Late entry', 'Clean breakout', 'Took profit early', 'News volatility', null, null, null];

/** Small seeded PRNG (mulberry32): same seed, same trades. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoDate(d) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Insert body of the demo trading account. */
export function demoAccountBody(existingCount = 0, color = '#7c3aed') {
  return {
    name: DEMO_ACCOUNT_NAME,
    slug: 'demo-sample-data',
    account_type: 'demo',
    platform: 'mt5',
    pnl_denomination: 'usd',
    starting_balance: DEMO_STARTING_BALANCE,
    color,
    is_default: existingCount === 0,
    connection_status: 'manual',
    is_public: false,
  };
}

/**
 * Trades for `account`, spread over the last ~6 months of weekdays, oldest first.
 * About 55% wins at 1.2-2.8R, losses at -1R, with a little noise on the PnL.
 */
export function buildDemoTrades(account, now = new Date(), count = DEMO_TRADE_COUNT) {
  const rand = rng(20260101);
  const days = [];
  for (let back = 1; days.length < count; back += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    // Skip some days so the calendar is not perfectly full.
    if (rand() < 0.25) continue;
    days.push(d);
  }
  days.reverse();

  return days.map((day, i) => {
    const sym = SYMBOLS[Math.floor(rand() * SYMBOLS.length)];
    const ses = SESSIONS[Math.floor(rand() * SESSIONS.length)];
    const buy = rand() < 0.5;
    const win = rand() < 0.55;
    const r = win ? Math.round((1.2 + rand() * 1.6) * 100) / 100 : -1;
    const pnl = Math.round((r * RISK_USD + (rand() - 0.5) * 8) * 100) / 100;
    const entry = sym.price * (1 + (rand() - 0.5) * 0.02);
    const dir = buy ? 1 : -1;
    const exit = entry + dir * sym.move * Math.abs(r) * (win ? 1 : -1);
    const open = new Date(day.getTime());
    open.setUTCHours(ses.hour, Math.floor(rand() * 60), 0, 0);
    const close = new Date(open.getTime() + (10 + Math.floor(rand() * 170)) * 60000);
    return {
      date: isoDate(day),
      result: win ? 'win' : 'loss',
      r_value: r,
      pnl_usd: pnl,
      notes: NOTES[i % NOTES.length],
      session: ses.session,
      source: 'manual',
      account: account.name,
      account_id: account.id,
      symbol: sym.symbol,
      direction: buy ? 'buy' : 'sell',
      entry_price: Number(entry.toFixed(sym.decimals)),
      exit_price: Number(exit.toFixed(sym.decimals)),
      lot_size: Math.round((0.1 + rand() * 0.9) * 100) / 100,
      open_time: open.toISOString(),
      close_time: close.toISOString(),
    };
  });
}

export const DEMO_COPY = Object.freeze({
  menu: 'Load demo data',
  confirmTitle: 'Load demo data?',
  confirmMessage: `This adds a "${DEMO_ACCOUNT_NAME}" account with ${DEMO_TRADE_COUNT} sample trades to your own admin login. It never touches other users, and you can delete the account any time.`,
  confirmLabel: 'Load demo data',
  exists: `You already have a "${DEMO_ACCOUNT_NAME}" account. Delete it first to load fresh demo data.`,
  failed: 'Could not load demo data.',
});
