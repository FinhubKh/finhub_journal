import {
  LuBookOpen,
  LuCalendarDays,
  LuChartCandlestick,
  LuChartLine,
  LuLandmark,
  LuLayoutDashboard,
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
  'journal-book': LuBookOpen,
  calendar: LuCalendarDays,
  news: LuNewspaper,
  macro: LuLandmark,
  backtests: LuChartCandlestick,
  chart: LuChartLine,
  compound: LuTrendingUp,
  leaderboard: LuTrophy,
  accounts: LuWallet,
  settings: LuSettings,
};

export function NavIcon({ id }) {
  const Icon = NAV_ICONS[id];
  return Icon ? <Icon aria-hidden="true" /> : null;
}
