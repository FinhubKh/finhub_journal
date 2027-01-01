import {
  LuActivity,
  LuBookOpen,
  LuBot,
  LuCalendarDays,
  LuChartCandlestick,
  LuChartLine,
  LuClock,
  LuCopy,
  LuFlame,
  LuFlaskConical,
  LuHistory,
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
  coach: LuBot,
  calendar: LuCalendarDays,
  charts: LuChartCandlestick,
  news: LuNewspaper,
  macro: LuLandmark,
  'technical-analysis': LuActivity,
  'technical-atr': LuFlame,
  'technical-sessions': LuClock,
  'strategy-lab': LuFlaskConical,
  'strategy-lab-list': LuFlaskConical,
  'strategy-lab-replay': LuHistory,
  'strategy-lab-compare': LuChartLine,
  chart: LuChartLine,
  'terminal-accounts': LuWallet,
  'terminal-copy': LuCopy,
  'terminal-trade': LuChartCandlestick,
  compound: LuTrendingUp,
  leaderboard: LuTrophy,
  accounts: LuWallet,
  settings: LuSettings,
};

export function NavIcon({ id }) {
  const Icon = NAV_ICONS[id];
  return Icon ? <Icon aria-hidden="true" /> : null;
}
