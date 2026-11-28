import { useMemo } from 'react';
import { card, cardBody, cardHd, cardTitle } from '../../lib/ui';
import { fmtPnlStrict } from '../../lib/format';
import { computeHighlights } from '../../lib/highlights';

export default function HighlightsCard({ overview, daily, denomination = 'usd', fill = false }) {
  const { bestDay, bestSession, bestTrade, worstTrade, winStreak, lossStreak, bestYear, bestMonth } = useMemo(() => ({
    ...computeHighlights({ daily, sessions: overview?.breakdown?.session }),
    bestTrade: overview?.breakdown?.maxTradeProfit || Number(overview?.bestTrade) || 0,
    worstTrade: overview?.breakdown?.largestLoss || Number(overview?.worstTrade) || 0,
    winStreak: overview?.breakdown?.maxConsWins || Number(overview?.bestStreak) || 0,
    lossStreak: overview?.breakdown?.maxConsLosses || Number(overview?.worstStreak) || 0,
  }), [overview, daily]);

  return (
    <div className={`${card} overflow-hidden ${fill ? 'flex h-full min-h-0 flex-col' : ''}`}>
      <div className={`${cardHd} shrink-0 !py-2.5`}>
        <div>
          <h3 className={cardTitle}>Highlights & Streaks</h3>
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">Extremes and most profitable segments</p>
        </div>
      </div>
      <div className={`${cardBody} ${fill ? 'min-h-0 flex-1 overflow-y-auto !py-3' : ''}`}>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Best trade</p>
            <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
              {bestTrade > 0 ? fmtPnlStrict(bestTrade, denomination) : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Worst trade</p>
            <p className="mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400">
              {worstTrade < 0 ? fmtPnlStrict(worstTrade, denomination) : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Win streak</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {winStreak > 0 ? winStreak : '—'}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-zinc-400">Consecutive wins</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Loss streak</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {lossStreak > 0 ? lossStreak : '—'}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-zinc-400">Consecutive losses</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Best day</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {bestDay}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Best session</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {bestSession}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Best year</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {bestYear}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Best month</p>
            <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
              {bestMonth}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
