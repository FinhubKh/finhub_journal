import { pnlSign } from '../../../lib/compounding/planView';

/** planView metric tones → v2 tones. Green / red are P&L and win / loss only. */
export const KPI_TONE = { positive: 'good', negative: 'bad', neutral: 'neutral' };

/** 'good' | 'bad' | 'neutral' for a P&L amount. */
export function pnlTone(amount) {
  return KPI_TONE[pnlSign(amount)];
}

/** Win / loss distribution chips (buildWinLossDistribution names). */
export const DISTRIBUTION_TONE = { Wins: 'good', Losses: 'bad', Breakeven: 'neutral' };
