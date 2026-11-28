import { useAppLimitsForm } from '../../hooks/useAdminLimits';
import { LIMITS_COPY, MAX_LIMIT, overrideCountNote } from '../../lib/adminLimits';
import {
  btnPrimary, card, cardHd, cardTitle, input, label, msgError, msgSuccess,
} from '../../lib/ui';

export default function AccountLimitsAdminPanel({ limits, overrideCount, onSaved }) {
  const { form, setField, busy, msg, handleSave } = useAppLimitsForm({ limits, onSaved });

  if (!limits) {
    return (
      <p className={msgError}>
        {LIMITS_COPY.notConfigured}
      </p>
    );
  }

  return (
    <section className={`${card} max-w-2xl`}>
      <div className={cardHd}>
        <h2 className={cardTitle}>Default limits per user</h2>
      </div>
      <form className="space-y-5 p-5" onSubmit={handleSave}>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {LIMITS_COPY.intro}
          {overrideCountNote(overrideCount)}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="limit-accounts">Trading accounts</label>
            <input
              id="limit-accounts"
              className={input}
              type="number"
              min={0}
              max={MAX_LIMIT}
              step={1}
              value={form.maxTradingAccounts}
              onChange={(e) => setField('maxTradingAccounts', e.target.value)}
            />
          </div>
          <div>
            <label className={label} htmlFor="limit-backtests">Backtesting strategies</label>
            <input
              id="limit-backtests"
              className={input}
              type="number"
              min={0}
              max={MAX_LIMIT}
              step={1}
              value={form.maxBacktests}
              onChange={(e) => setField('maxBacktests', e.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {LIMITS_COPY.lowering}
        </p>
        {msg ? <p className={msg.type === 'error' ? msgError : msgSuccess}>{msg.text}</p> : null}
        <div className="flex justify-end">
          <button className={btnPrimary} type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save defaults'}
          </button>
        </div>
      </form>
    </section>
  );
}
