/** The four-step "connect with your investor password" guide (classic Setup, v2 Accounts). */
export const INVESTOR_GUIDE_STEPS = Object.freeze([
  {
    n: 1,
    title: 'Create or pick an account',
    desc: 'In Finhub open Accounts. Add a trading account (choose MetaTrader 4 or 5), or use one you already have.',
    tip: 'Choose Investor password when creating the account, or connect it later on the account card.',
    action: 'accounts',
  },
  {
    n: 2,
    title: 'Find your investor password',
    desc: 'In MetaTrader 4 or 5, open your account details and copy the investor (read-only) password — not the master password.',
    tip: 'Investor access can view history but cannot place trades. That is what we need for sync.',
    action: null,
  },
  {
    n: 3,
    title: 'Connect credentials in Finhub',
    desc: 'On the account card, open Investor password sync. Choose your broker, pick the MT4/MT5 server, then enter login and investor password.',
    tip: 'Use the exact server name from the MetaTrader login box (e.g. Exness-MT5Real36 or ICMarkets-Demo).',
    action: 'accounts',
  },
  {
    n: 4,
    title: 'Sync your closed trades',
    desc: 'Save credentials and your first sync imports your full history. After that, closed trades sync automatically — nothing to install.',
    tip: 'You’re done when trades appear in the journal. Sync again anytime for a fresh pull.',
    action: 'done',
  },
]);

export const INVESTOR_GUIDE_COPY = Object.freeze({
  title: 'Investor password sync',
  lead: 'Connect with a read-only MetaTrader login. We pull closed trades for you.',
  noEa: 'No EA required',
  readOnly: 'Read-only',
  openAccounts: 'Open accounts & investor sync',
  done: 'Setup complete — sync anytime with investor password. No EA needed.',
});

/** Keyboard step for the full-page guide: +1 (ArrowRight / Enter), -1 (ArrowLeft) or 0. */
export function guideKeyStep(key) {
  if (key === 'ArrowRight' || key === 'Enter') return 1;
  if (key === 'ArrowLeft') return -1;
  return 0;
}
