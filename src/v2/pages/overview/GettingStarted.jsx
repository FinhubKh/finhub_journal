import { AUTO_SYNC_HINT } from '../../../lib/syncStatus';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';

function Step({ index, state, title, action, children }) {
  return (
    <li className="ov-step" data-state={state}>
      <span className="ov-step__dot" aria-hidden="true">{state === 'done' ? '✓' : index}</span>
      <div>
        <p className="ov-step__title">
          {title}
          <span className="sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (next step)' : ''}</span>
        </p>
        {state !== 'done' ? <div className="ov-step__text">{children}</div> : null}
        {state === 'current' && action ? <div className="ov-step__action">{action}</div> : null}
      </div>
    </li>
  );
}

/** First-run checklist, shown until the portfolio has any trades or cashflow. */
export function GettingStarted({ firstAccount, onAddAccount, onOpenAccount, onOpenLeaderboard, onOpenChecklist }) {
  const hasAccount = Boolean(firstAccount);
  return (
    <GlassCard>
      <p className="ov-eyebrow">Getting started</p>
      <h2 className="ov-start__title">
        {hasAccount ? 'One more step — pull your trades' : 'Set up your journal in 2 minutes'}
      </h2>
      <ol className="ov-steps">
        <Step
          index={1}
          state={hasAccount ? 'done' : 'current'}
          title="Connect your trading account"
          action={<Button variant="primary" onClick={onAddAccount}>Add account</Button>}
        >
          Use your MT4 / MT5 <strong>investor password</strong>. It&apos;s read-only — we can see your history but
          can never place or close trades.
        </Step>
        <Step
          index={2}
          state={hasAccount ? 'current' : 'upcoming'}
          title="Pull your trade history"
          action={hasAccount ? (
            <Button variant="primary" onClick={() => onOpenAccount(firstAccount.id)}>Open {firstAccount.name}</Button>
          ) : null}
        >
          Press Sync once to import your full history. After that your account {AUTO_SYNC_HINT} — no need to come
          back and press it.
        </Step>
        <Step index={3} state="upcoming" title="Put your stats to work">
          Check{' '}
          <button type="button" className="ov-link" onClick={onOpenLeaderboard}>SIAC eligibility and the leaderboard</button>
          , or set up your{' '}
          <button type="button" className="ov-link" onClick={onOpenChecklist}>pre-trade checklist</button>.
        </Step>
      </ol>
    </GlassCard>
  );
}

export function EmptyOverview({ onOpenAccounts }) {
  return (
    <GlassCard className="ov-empty">
      <h2>No trades in this view yet</h2>
      <p>Connect MetaTrader from Accounts, or switch accounts above.</p>
      <Button variant="ghost" onClick={onOpenAccounts}>Open Accounts</Button>
    </GlassCard>
  );
}
