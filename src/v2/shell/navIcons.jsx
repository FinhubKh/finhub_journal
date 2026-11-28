import {
  LuCalendarDays,
  LuChartCandlestick,
  LuLayoutDashboard,
  LuListChecks,
  LuNewspaper,
  LuNotebookPen,
  LuSettings,
  LuTrendingUp,
  LuTrophy,
  LuWallet,
} from 'react-icons/lu';

const NAV_ICONS = {
  overview: LuLayoutDashboard,
  log: LuNotebookPen,
  calendar: LuCalendarDays,
  news: LuNewspaper,
  backtests: LuChartCandlestick,
  checklist: LuListChecks,
  compound: LuTrendingUp,
  leaderboard: LuTrophy,
  accounts: LuWallet,
  settings: LuSettings,
};

export function NavIcon({ id }) {
  const Icon = NAV_ICONS[id];
  return Icon ? <Icon aria-hidden="true" /> : null;
}
