import { RESULT_OPTIONS, SESSION_OPTIONS } from '../../../lib/tradeLogView';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Select from '../../ui/Select';

/** `log` is the object returned by useTradeLog(). */
export default function LogFilters({ log }) {
  const { filters, setFilter } = log;
  // While accounts load, the active account may not be in the list yet; show a placeholder
  // instead of silently displaying "All accounts" (which then can't be re-selected).
  const accountOptions = log.accountOptions.some((o) => o.value === log.accountValue)
    ? log.accountOptions
    : [{ value: log.accountValue, label: 'Loading account…', disabled: true }, ...log.accountOptions];
  return (
    <div className="v2-glass lg-filters" role="search" aria-label="Filter trades">
      <Field label="Result">
        <Select value={filters.result} onChange={(e) => setFilter('result', e.target.value)} options={RESULT_OPTIONS} />
      </Field>
      <Field label="Session">
        <Select
          value={log.isCashFilter ? '' : filters.session}
          onChange={(e) => setFilter('session', e.target.value)}
          options={SESSION_OPTIONS}
          disabled={log.isCashFilter}
        />
      </Field>
      <Field label="Account">
        <Select value={log.accountValue} onChange={(e) => log.setAccount(e.target.value)} options={accountOptions} />
      </Field>
      <Field label="From">
        <Input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
      </Field>
      <Field label="To">
        <Input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} />
      </Field>
      <Button variant="ghost" className="lg-filters__clear" onClick={log.clearFilters} disabled={!log.hasFilters}>
        Clear filters
      </Button>
    </div>
  );
}
