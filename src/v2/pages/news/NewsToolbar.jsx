import { LuCheck, LuChevronDown, LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import {
  CALENDAR_CURRENCIES,
  CALENDAR_DAY_SCOPES,
  CALENDAR_IMPACTS,
  canGoBack,
  canGoForward,
  currencyFilterLabel,
  dayFilterLabel,
  impactFilterLabel,
  shiftWeek,
  toggleInOrder,
  weekLabel,
} from '../../../lib/economicCalendar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Menu, MenuCheckboxItem, MenuSeparator } from '../../ui/Menu';
import CurrencyFlag from './CurrencyFlag';

const IMPACT_IDS = CALENDAR_IMPACTS.map((i) => i.id);

function FilterRadio({ selected, label, onSelect }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      className="v2-menu__item v2-menu__item--check"
      onClick={onSelect}
    >
      <span className="v2-menu__check" aria-hidden="true">{selected ? <LuCheck /> : null}</span>
      <span>{label}</span>
    </button>
  );
}

function shortDayLabel(day, full) {
  if (day === 'all') return 'All';
  return full;
}

function shortCurrencyLabel(currencies, full) {
  if (!currencies.length) return 'All';
  return full;
}

function shortImpactLabel(impacts, full) {
  if (impacts.length === CALENDAR_IMPACTS.length) return 'All';
  return full;
}

/** Week arrows + dropdowns for day scope, currencies and impact. */
export default function NewsToolbar({ weekStart, currentWeek, firstWeek, onWeek, filter, onFilter, now }) {
  const currencyText = currencyFilterLabel(filter.currencies);
  const impactText = impactFilterLabel(filter.impacts);
  const dayText = dayFilterLabel(filter.day);
  const dayShort = shortDayLabel(filter.day, dayText);
  const currencyShort = shortCurrencyLabel(filter.currencies, currencyText);
  const impactShort = shortImpactLabel(filter.impacts, impactText);

  function setDay(day) {
    onFilter({ ...filter, day });
    if (day === 'today' && weekStart !== currentWeek) onWeek(currentWeek);
  }

  return (
    <div className="nw-head__bar">
      <div className="nw-week">
        <IconButton
          label="Previous week"
          disabled={!canGoBack(weekStart, firstWeek) || filter.day === 'today'}
          onClick={() => onWeek(shiftWeek(weekStart, -1))}
        >
          <LuChevronLeft aria-hidden="true" />
        </IconButton>
        <h2 className="nw-week__label" aria-live="polite">{weekLabel(weekStart, now)}</h2>
        <IconButton
          label="Next week"
          disabled={!canGoForward(weekStart, currentWeek) || filter.day === 'today'}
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
          className="nw-dd"
          align="start"
          label={`Day: ${dayText}`}
          trigger={(
            <span className="nw-dd__btn" data-active={filter.day !== 'all' || undefined}>
              <span className="nw-dd__eyebrow">Day</span>
              <span className="nw-dd__val">
                <span className="nw-dd__val-full">{dayText}</span>
                <span className="nw-dd__val-short">{dayShort}</span>
              </span>
              <LuChevronDown aria-hidden="true" />
            </span>
          )}
        >
          {CALENDAR_DAY_SCOPES.map((scope) => (
            <FilterRadio
              key={scope.id}
              selected={filter.day === scope.id}
              label={scope.label}
              onSelect={() => setDay(scope.id)}
            />
          ))}
        </Menu>

        <Menu
          className="nw-dd"
          align="start"
          label={`Currencies: ${currencyText}`}
          trigger={(
            <span className="nw-dd__btn" data-active={filter.currencies.length > 0 || undefined}>
              <span className="nw-dd__eyebrow">Currencies</span>
              <span className="nw-dd__val">
                <span className="nw-dd__val-full">{currencyText}</span>
                <span className="nw-dd__val-short">{currencyShort}</span>
              </span>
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
              <CurrencyFlag currency={code} />
            </MenuCheckboxItem>
          ))}
        </Menu>

        <Menu
          className="nw-dd"
          align="start"
          label={`Impact: ${impactText}`}
          trigger={(
            <span
              className="nw-dd__btn"
              data-active={filter.impacts.length !== CALENDAR_IMPACTS.length || undefined}
            >
              <span className="nw-dd__eyebrow">Impact</span>
              <span className="nw-dd__val">
                <span className="nw-dd__val-full">{impactText}</span>
                <span className="nw-dd__val-short">{impactShort}</span>
              </span>
              <LuChevronDown aria-hidden="true" />
            </span>
          )}
        >
          <MenuCheckboxItem
            checked={filter.impacts.length === CALENDAR_IMPACTS.length}
            onChange={() => onFilter({ ...filter, impacts: IMPACT_IDS.slice() })}
          >
            All impacts
          </MenuCheckboxItem>
          <MenuSeparator />
          {CALENDAR_IMPACTS.map((impact) => (
            <MenuCheckboxItem
              key={impact.id}
              checked={filter.impacts.includes(impact.id)}
              onChange={() => onFilter({
                ...filter,
                impacts: toggleInOrder(filter.impacts, impact.id, IMPACT_IDS),
              })}
            >
              <span className="nw-dd__impact nw-impact" data-impact={impact.id}>
                <span className="nw-swatch" data-impact={impact.id} aria-hidden="true" />
                {impact.label}
              </span>
            </MenuCheckboxItem>
          ))}
        </Menu>
      </div>
    </div>
  );
}
