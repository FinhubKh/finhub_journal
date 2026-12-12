import { useEffect, useId, useRef, useState } from 'react';
import { LuCalendar, LuChevronDown } from 'react-icons/lu';
import { dateRangeLabel, dateRangePresets, orderedDateRange } from '../../../lib/tradeLogView';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';

/** Compact date-range filter pill with quick presets and From/To inputs in a popover. */
export default function DateRangeFilter({ from, to, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const popRef = useRef(null);
  const popId = useId();
  const titleId = useId();

  const presets = open ? dateRangePresets() : [];
  const hasDates = Boolean(from || to);
  const label = dateRangeLabel(from, to);
  const shortLabel = hasDates ? label : 'Any';

  useEffect(() => {
    if (!open) return undefined;
    const initial = popRef.current?.querySelector('.lg-preset[aria-pressed="true"]')
      || popRef.current?.querySelector('.lg-preset');
    initial?.focus();

    function onPointerDown(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function applyRange(nextFrom, nextTo) {
    onChange('from', nextFrom);
    onChange('to', nextTo);
  }

  // A From later than To is swapped once the date is entered (on leaving the field or closing
  // the popover), not on every keystroke: while a year is typed the value passes through
  // 0002, 0020, 0202... Until then the label and the query (useTradeLog) use the ordered range.
  function swapIfReversed() {
    const ordered = orderedDateRange(from, to);
    if (ordered.from !== from) applyRange(ordered.from, ordered.to);
  }

  useEffect(() => {
    if (!open) swapIfReversed();
  }, [open, from, to]);

  return (
    <div className="v2-menu lg-date" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="lg-pill"
        data-active={hasDates || undefined}
        aria-label={`Date range: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <LuCalendar className="lg-pill__icon" aria-hidden="true" />
        <span className="lg-pill__eyebrow">Dates</span>
        <span className="lg-pill__val">
          <span className="lg-pill__val-full">{label}</span>
          <span className="lg-pill__val-short">{shortLabel}</span>
        </span>
        <LuChevronDown className="lg-pill__chev" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={popId}
          ref={popRef}
          role="dialog"
          aria-labelledby={titleId}
          className="v2-menu__pop v2-menu__pop--start lg-datepop"
        >
          <p id={titleId} className="lg-datepop__heading">Date range</p>
          <div className="lg-datepop__presets" role="group" aria-label="Quick ranges">
            {presets.map((p) => {
              const pressed = from === p.from && to === p.to;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="lg-preset"
                  aria-pressed={pressed}
                  onClick={() => {
                    applyRange(p.from, p.to);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div role="separator" className="v2-menu__sep" />

          <div className="lg-datepop__fields">
            <Field label="From">
              <Input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => onChange('from', e.target.value)}
                onBlur={swapIfReversed}
              />
            </Field>
            <Field label="To">
              <Input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => onChange('to', e.target.value)}
                onBlur={swapIfReversed}
              />
            </Field>
          </div>

          <div className="lg-datepop__foot">
            <Button
              variant="ghost"
              size="md"
              className="lg-datepop__btn"
              disabled={!hasDates}
              onClick={() => applyRange('', '')}
            >
              Reset
            </Button>
            <Button
              variant="primary"
              size="md"
              className="lg-datepop__btn"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
