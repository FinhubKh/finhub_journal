import { useRiskPill } from '../../hooks/useRiskPill';
import SiacLogo from './SiacLogo';

const TONE_DOT = {
  eligible: 'bg-emerald-500',
  not_eligible: 'bg-zinc-400 dark:bg-zinc-500',
  needs_history: 'bg-zinc-400 dark:bg-zinc-500',
  unconfigured: 'bg-zinc-300 dark:bg-zinc-600',
};

const TOOLBAR_PILL =
  'inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-xs font-semibold shadow-xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600 dark:hover:bg-zinc-800';

/**
 * Compact SIAC status control for overview header.
 * Hidden in portfolio view.
 */
export default function RiskStatusPill({ className = '', onClick, variant = 'default' }) {
  const pill = useRiskPill(onClick);
  if (!pill) return null;

  const { tone, text, primary, secondary, open } = pill;
  const toolbar = variant === 'toolbar';

  return (
    <button
      type="button"
      className={
        toolbar
          ? `${TOOLBAR_PILL} ${className}`.trim()
          : `inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200 transition hover:bg-zinc-100 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800 ${className}`.trim()
      }
      title="View SIAC eligibility"
      onClick={open}
    >
      {toolbar ? (
        <>
          <span className="font-semibold text-zinc-800 dark:text-zinc-100">{primary}</span>
          {secondary ? (
            <span className="font-normal text-zinc-400 dark:text-zinc-500">· {secondary}</span>
          ) : null}
        </>
      ) : (
        <>
          <SiacLogo size={14} alt="" />
          <span className="whitespace-nowrap">{text}</span>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT[tone] || TONE_DOT.unconfigured}`} aria-hidden />
        </>
      )}
    </button>
  );
}
