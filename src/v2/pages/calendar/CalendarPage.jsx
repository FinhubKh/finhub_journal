import { useEffect, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { useCalendarData } from '../../../hooks/useCalendarData';
import { MONTHS, dateString } from '../../../lib/calendarCells';
import DailyPnlModal from '../../shared/DailyPnlModal';
import ShareCardModal from '../../shared/shareCard/ShareCardModal';
import CalendarDayModal from './CalendarDayModal';
import Legend from './Legend';
import MonthDetail from './MonthDetail';
import YearGrid from './YearGrid';
import './calendar.css';

export default function CalendarPage() {
  const cal = useCalendarData();
  const { activeAccount, viewMode } = useAppData();
  const [sharingMonth, setSharingMonth] = useState(false);

  // The month share dialog belongs to the month on screen: leaving it (or switching account) closes it.
  useEffect(() => {
    setSharingMonth(false);
  }, [cal.screen, cal.year, cal.month, viewMode, activeAccount?.id]);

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
        : <MonthDetail cal={cal} header={header} onShare={() => setSharingMonth(true)} />}

      <Legend showManual={cal.useOverrides} />

      <CalendarDayModal
        open={Boolean(cal.viewDay)}
        date={cal.viewDay?.date}
        pnl={cal.viewDay?.pnl || 0}
        denomination={cal.denomination}
        onClose={cal.closeDay}
      />

      <ShareCardModal
        open={sharingMonth && cal.screen !== 'year'}
        onClose={() => setSharingMonth(false)}
        kind="month"
        date={dateString(cal.year, cal.month, 1)}
        accountId={viewMode === 'portfolio' ? null : activeAccount?.id || null}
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
