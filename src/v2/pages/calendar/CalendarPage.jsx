import { useEffect, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { useCalendarData } from '../../../hooks/useCalendarData';
import { dateString } from '../../../lib/calendarCells';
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
  const [sharingWeek, setSharingWeek] = useState(null);

  // Share dialogs belong to the month on screen: leaving it (or switching account) closes them.
  useEffect(() => {
    setSharingMonth(false);
    setSharingWeek(null);
  }, [cal.screen, cal.year, cal.month, viewMode, activeAccount?.id]);

  const shareAccountId = viewMode === 'portfolio' ? null : activeAccount?.id || null;

  return (
    <div className={`cal-page${cal.screen === 'year' ? ' cal-page--year' : ''}`}>
      {cal.screen === 'year'
        ? <YearGrid cal={cal} />
        : (
          <MonthDetail
            cal={cal}
            onShare={() => setSharingMonth(true)}
            onShareWeek={setSharingWeek}
          />
        )}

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
        accountId={shareAccountId}
      />

      <ShareCardModal
        open={Boolean(sharingWeek) && cal.screen !== 'year'}
        onClose={() => setSharingWeek(null)}
        kind="week"
        date={sharingWeek?.start || null}
        endDate={sharingWeek?.end || null}
        accountId={shareAccountId}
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
