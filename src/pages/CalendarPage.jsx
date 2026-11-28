import AccountViewDropdown from '../components/layout/AccountViewDropdown';
import DailyPnlModal from '../components/modals/DailyPnlModal';
import { YearView, MonthDetailView } from '../components/calendar/CalendarViews';
import { useCalendarData } from '../hooks/useCalendarData';
import { dashboardPageWide } from '../lib/ui';

export default function CalendarPage() {
  const cal = useCalendarData();

  return (
    <div className={dashboardPageWide}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Calendar</h1>
          <p className="text-sm text-zinc-500">Filter by account or view all accounts.</p>
        </div>
        <AccountViewDropdown />
      </div>
      {cal.screen === 'year' ? (
        <YearView
          year={cal.year}
          yearDays={cal.yearDays}
          overrideMap={cal.overrideMap}
          useOverrides={cal.useOverrides}
          denomination={cal.denomination}
          loading={cal.loading}
          onYearChange={cal.setYear}
          onSelectMonth={cal.openMonth}
        />
      ) : (
        <MonthDetailView
          year={cal.year}
          month={cal.month}
          monthDays={cal.monthDays}
          overrideMap={cal.overrideMap}
          useOverrides={cal.useOverrides}
          denomination={cal.denomination}
          loading={cal.loading}
          onBack={cal.backToYear}
          onPrevMonth={cal.prevMonth}
          onNextMonth={cal.nextMonth}
          onEditDay={cal.openDayEditor}
        />
      )}

      {cal.editDay && (
        <DailyPnlModal
          date={cal.editDay.date}
          tradesSum={cal.editDay.tradesSum}
          tradeCount={cal.editDay.tradeCount}
          override={cal.editDay.override}
          denomination={cal.denomination}
          onClose={cal.closeDayEditor}
          onSaved={cal.handleDailySaved}
        />
      )}
    </div>
  );
}
