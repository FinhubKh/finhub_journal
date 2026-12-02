import { useAppData } from '../../../context/AppDataContext';
import { useCalendarData } from '../../../hooks/useCalendarData';
import { MONTHS } from '../../../lib/calendarCells';
import DailyPnlModal from '../../shared/DailyPnlModal';
import CalendarDayModal from './CalendarDayModal';
import Legend from './Legend';
import MonthDetail from './MonthDetail';
import YearGrid from './YearGrid';
import './calendar.css';

export default function CalendarPage() {
  const cal = useCalendarData();
  const { activeAccount } = useAppData();

  const accountLabel = cal.useOverrides ? 'All accounts' : activeAccount?.name || 'Account';
  const header = (
    <header className="cal-head">
      {cal.screen === 'year' ? null : (
        <h2 className="cal-head__title">{MONTHS[cal.month - 1]}</h2>
      )}
      <p className="cal-head__account">{accountLabel}</p>
    </header>
  );

  return (
    <div className={`cal-page${cal.screen === 'year' ? ' cal-page--year' : ''}`}>
      {cal.screen === 'year'
        ? <YearGrid cal={cal} header={header} />
        : <MonthDetail cal={cal} header={header} />}

      <Legend showManual={cal.useOverrides} />

      <CalendarDayModal
        open={Boolean(cal.viewDay)}
        date={cal.viewDay?.date}
        pnl={cal.viewDay?.pnl || 0}
        denomination={cal.denomination}
        onClose={cal.closeDay}
      />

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
    </div>
  );
}
