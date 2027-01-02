import { calendarCountry } from '../../../lib/economicCalendar';
import './currency-flag.css';

/** Flag plus currency code for an economic-calendar event. */
export default function CurrencyFlag({ currency, showCode = true, className = '' }) {
  const country = calendarCountry(currency);
  const code = String(currency || '').toUpperCase();
  if (!code) return null;
  return (
    <span className={`nw-ccy ${className}`.trim()} title={country ? `${country.name} · ${code}` : code}>
      {country?.flag ? (
        <span className="nw-ccy__flag" role="img" aria-label={country.name}>{country.flag}</span>
      ) : null}
      {showCode ? <span className="nw-ccy__code">{code}</span> : null}
    </span>
  );
}
