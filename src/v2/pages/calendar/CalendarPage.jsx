import { useAppData } from '../../../context/AppDataContext';
import { useCalendarData } from '../../../hooks/useCalendarData';
import { MONTHS } from '../../../lib/calendarCells';
import DailyPnlModal from '../../shared/DailyPnlModal';
import Legend from './Legend';
import MonthDetail from './MonthDetail';
import YearGrid from './YearGrid';
import './calendar.css';

export default function CalendarPage() {
  const cal = useCalendarData();
  const { activeAccount } = useAppData();

  const header = (
    <header className="cal-head">
      <h2 className="cal-head__title">{cal.screen === 'year' ? cal.year : MONTHS[cal.month - 1]}</h2>
      <p className="cal-head__sub">
        {cal.useOverrides ? 'All accounts' : activeAccount?.name || 'Account'}
      </p>
    </header>
  );

  return (
    <>
      {cal.screen === 'year'
        ? <YearGrid cal={cal} header={header} />
        : <MonthDetail cal={cal} header={header} />}

      <Legend showManual={cal.useOverrides} />

      {cal.editDay ? (
        <DailyPnlModal
          date={cal.editDay.date}
          tradesSum={cal.editDay.tradesSum}
          tradeCount={cal.editDay.tradeCount}
          override={cal.editDay.override}
          denomination={cal.denomination}
          onClose={cal.closeDayEditor}
          onSaved={cal.handleDailySaved}
        />
      ) : null}
    </>
  );
}
