import { useRef } from 'react';
import { LuCheck, LuChevronDown, LuX } from 'react-icons/lu';
import { RESULT_OPTIONS, SESSION_OPTIONS, resultTone } from '../../../lib/tradeLogView';
import { useRovingToolbar } from '../../lib/useRovingToolbar';
import { Menu } from '../../ui/Menu';
import DateRangeFilter from './DateRangeFilter';

const TOOLBAR_ITEM = ':scope > .v2-menu > .v2-menu__trigger, :scope > .lg-date > .lg-pill, :scope > .lg-clear';

function FilterOption({ selected, tone, label, onSelect }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      className="v2-menu__item lg-opt"
      onClick={onSelect}
    >
      <span className="lg-opt__main">
        {tone ? <span className="lg-dot" data-tone={tone} aria-hidden="true" /> : null}
        <span>{label}</span>
      </span>
      {selected ? <LuCheck className="lg-opt__check" aria-hidden="true" /> : null}
    </button>
  );
}

/** `log` is the object returned by useTradeLog(). */
export default function LogFilters({ log }) {
  const { filters, setFilter } = log;
  const barRef = useRef(null);

  const resultLabel = RESULT_OPTIONS.find((o) => o.value === filters.result)?.label ?? 'All results';
  const resultShort = filters.result === '' ? 'All' : resultLabel;
  const resultActive = filters.result !== '';
  const resultDotTone = resultActive ? resultTone(filters.result) : null;

  const sessionValue = log.isCashFilter ? '' : filters.session;
  const sessionLabel = SESSION_OPTIONS.find((o) => o.value === sessionValue)?.label ?? 'All sessions';
  const sessionShort = sessionValue === '' ? 'All' : sessionLabel;
  const sessionActive = !log.isCashFilter && sessionValue !== '';

  useRovingToolbar(barRef, TOOLBAR_ITEM);

  function handleClear() {
    log.clearFilters();
    barRef.current?.querySelector(TOOLBAR_ITEM)?.focus();
  }

  return (
    <search className="lg-filters" role="search" aria-label="Filter trades">
      <div
        ref={barRef}
        className="lg-filters__bar"
        role="toolbar"
        focusgroup="toolbar wrap"
        aria-label="Trade filters"
      >
        <Menu
          align="start"
          className="lg-filter"
          label={`Result: ${resultLabel}`}
          trigger={(
            <span className="lg-pill" data-active={resultActive || undefined}>
              <span className="lg-pill__eyebrow">Result</span>
              {resultDotTone ? <span className="lg-dot" data-tone={resultDotTone} aria-hidden="true" /> : null}
              <span className="lg-pill__val">
                <span className="lg-pill__val-full">{resultLabel}</span>
                <span className="lg-pill__val-short">{resultShort}</span>
              </span>
              <LuChevronDown className="lg-pill__chev" aria-hidden="true" />
            </span>
          )}
        >
          {RESULT_OPTIONS.map((o) => (
            <FilterOption
              key={o.value || 'all'}
              selected={filters.result === o.value}
              tone={o.value ? resultTone(o.value) : null}
              label={o.label}
              onSelect={() => setFilter('result', o.value)}
            />
          ))}
        </Menu>

        <Menu
          align="start"
          className="lg-filter"
          disabled={log.isCashFilter}
          label={`Session: ${sessionLabel}`}
          trigger={(
            <span className="lg-pill" data-active={sessionActive || undefined}>
              <span className="lg-pill__eyebrow">Session</span>
              <span className="lg-pill__val">
                <span className="lg-pill__val-full">{sessionLabel}</span>
                <span className="lg-pill__val-short">{sessionShort}</span>
              </span>
              <LuChevronDown className="lg-pill__chev" aria-hidden="true" />
            </span>
          )}
        >
          {SESSION_OPTIONS.map((o) => (
            <FilterOption
              key={o.value || 'all'}
              selected={sessionValue === o.value}
              label={o.label}
              onSelect={() => setFilter('session', o.value)}
            />
          ))}
        </Menu>

        <DateRangeFilter from={filters.from} to={filters.to} onChange={setFilter} />

        {log.hasFilters ? (
          <button type="button" className="lg-clear" onClick={handleClear}>
            <LuX aria-hidden="true" />
            <span>Clear</span>
          </button>
        ) : null}
      </div>
    </search>
  );
}
