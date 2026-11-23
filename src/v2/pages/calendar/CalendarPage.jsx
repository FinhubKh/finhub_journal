import AccountViewDropdown from '../../../components/layout/AccountViewDropdown';
import DailyPnlModal from '../../../components/modals/DailyPnlModal';
import { useAppData } from '../../../context/AppDataContext';
import { useCalendarData } from '../../../hooks/useCalendarData';
import { MONTHS } from '../../../lib/calendarCells';
import Legend from './Legend';
import MonthDetail from './MonthDetail';
import YearGrid from './YearGrid';
import './calendar.css';

export default function CalendarPage() {
  const cal = useCalendarData();
  const { activeAccount } = useAppData();

  return (
    <>
      <header className="cal-head">
        <div>
          <h2 className="cal-head__title">{cal.screen === 'year' ? cal.year : MONTHS[cal.month - 1]}</h2>
          <p className="cal-head__sub">
            {cal.useOverrides ? 'All accounts' : activeAccount?.name || 'Account'}
          </p>
        </div>
        {/* Classic switcher, re-skinned (the sidebar one is hidden in dock mode). */}
        <div className="cal-head__acct v2-reskin">
          <AccountViewDropdown variant="toolbar" />
        </div>
      </header>

      {cal.screen === 'year' ? <YearGrid cal={cal} /> : <MonthDetail cal={cal} />}

      <Legend showManual={cal.useOverrides} />

      {cal.editDay ? (
        <div className="v2-reskin">
          <DailyPnlModal
            date={cal.editDay.date}
            tradesSum={cal.editDay.tradesSum}
            tradeCount={cal.editDay.tradeCount}
            override={cal.editDay.override}
            denomination={cal.denomination}
            onClose={cal.closeDayEditor}
            onSaved={cal.handleDailySaved}
          />
        </div>
      ) : null}
    </>
  );
}
