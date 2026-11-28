import { LuChevronDown, LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import {
  CALENDAR_CURRENCIES,
  CALENDAR_IMPACTS,
  canGoBack,
  canGoForward,
  currencyFilterLabel,
  shiftWeek,
  toggleInOrder,
  weekLabel,
} from '../../../lib/economicCalendar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Menu, MenuCheckboxItem, MenuSeparator } from '../../ui/Menu';

const IMPACT_IDS = CALENDAR_IMPACTS.map((i) => i.id);

/** Week arrows + "This week", the Currencies dropdown and the Impact toggles. */
export default function NewsToolbar({ weekStart, currentWeek, firstWeek, onWeek, filter, onFilter, now }) {
  const currencyText = currencyFilterLabel(filter.currencies);

  return (
    <div className="nw-head__bar">
      <div className="nw-week">
        <IconButton
          label="Previous week"
          disabled={!canGoBack(weekStart, firstWeek)}
          onClick={() => onWeek(shiftWeek(weekStart, -1))}
        >
          <LuChevronLeft aria-hidden="true" />
        </IconButton>
        <h2 className="nw-week__label" aria-live="polite">{weekLabel(weekStart, now)}</h2>
        <IconButton
          label="Next week"
          disabled={!canGoForward(weekStart, currentWeek)}
          onClick={() => onWeek(shiftWeek(weekStart, 1))}
        >
          <LuChevronRight aria-hidden="true" />
        </IconButton>
        <Button className="nw-week__today" disabled={weekStart === currentWeek} onClick={() => onWeek(currentWeek)}>
          This week
        </Button>
      </div>

      <div className="nw-controls">
        <Menu
          className="nw-cur"
          align="start"
          label={`Currencies: ${currencyText}`}
          trigger={(
            <span className="nw-cur__btn">
              {currencyText}
              <LuChevronDown aria-hidden="true" />
            </span>
          )}
        >
          <MenuCheckboxItem
            checked={filter.currencies.length === 0}
            onChange={() => onFilter({ ...filter, currencies: [] })}
          >
            All currencies
          </MenuCheckboxItem>
          <MenuSeparator />
          {CALENDAR_CURRENCIES.map((code) => (
            <MenuCheckboxItem
              key={code}
              checked={filter.currencies.includes(code)}
              onChange={() => onFilter({ ...filter, currencies: toggleInOrder(filter.currencies, code, CALENDAR_CURRENCIES) })}
            >
              {code}
            </MenuCheckboxItem>
          ))}
        </Menu>

        <div className="nw-impacts" role="group" aria-label="Impact">
          {CALENDAR_IMPACTS.map((impact) => (
            <button
              key={impact.id}
              type="button"
              className="nw-toggle"
              aria-pressed={filter.impacts.includes(impact.id)}
              onClick={() => onFilter({ ...filter, impacts: toggleInOrder(filter.impacts, impact.id, IMPACT_IDS) })}
            >
              <span className="nw-swatch" data-impact={impact.id} aria-hidden="true" />
              {impact.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
