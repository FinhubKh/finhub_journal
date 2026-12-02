import Legend from '../calendar/Legend';
import MonthDetail from '../calendar/MonthDetail';
import YearGrid from '../calendar/YearGrid';
import '../calendar/calendar.css';

/** cal = useBacktestCalendar(): read-only, years limited to the data, days open their trades. */
export default function BacktestCalendar({ cal }) {
  const year = cal.screen === 'year';
  return (
    <div className={`cal-page${year ? ' cal-page--year' : ''}`}>
      {year ? <YearGrid cal={cal} /> : <MonthDetail cal={cal} />}
      <Legend showManual={false} />
    </div>
  );
}
