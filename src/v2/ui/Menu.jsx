import { useEffect, useId, useRef, useState } from 'react';
import { LuCheck } from 'react-icons/lu';

const ITEM = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]';
/** Choosing one of these closes the menu; checkbox items toggle and keep it open. */
const CLOSING_ITEM = '[role="menuitem"], [role="menuitemradio"]';

/**
 * Popover menu. Closes on outside click, Escape, or choosing an item; focus then returns to the
 * trigger. Arrow keys move focus. Items are MenuItem, MenuCheckboxItem (multi-select: toggling
 * keeps the menu open), or any element with role "menuitem" or "menuitemradio" (the checked
 * radio gets the initial focus). className goes on the root.
 */
export function Menu({ trigger, label, align = 'end', className = '', children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const popRef = useRef(null);
  const triggerRef = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const items = () => [...(popRef.current?.querySelectorAll(ITEM) ?? [])];
    (popRef.current?.querySelector('[role="menuitemradio"][aria-checked="true"]') || items()[0])?.focus();

    function onPointerDown(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const list = items();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[next].focus();
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={`v2-menu ${className}`.trim()} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="v2-menu__trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={id}
          ref={popRef}
          role="menu"
          aria-label={label}
          className={`v2-menu__pop${align === 'start' ? ' v2-menu__pop--start' : ''}`}
          onClick={(e) => {
            if (!e.target.closest(CLOSING_ITEM)) return;
            setOpen(false);
            triggerRef.current?.focus();
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({ icon, danger = false, children, ...rest }) {
  return (
    <button type="button" role="menuitem" className={`v2-menu__item${danger ? ' v2-menu__item--danger' : ''}`} {...rest}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

/** A multi-select item: role "menuitemcheckbox", a check box, and onChange(nextChecked). */
export function MenuCheckboxItem({ checked, onChange, children, ...rest }) {
  const on = Boolean(checked);
  return (
    <button
      type="button"
      {...rest}
      role="menuitemcheckbox"
      aria-checked={on}
      className="v2-menu__item v2-menu__item--check"
      onClick={() => onChange(!on)}
    >
      <span className="v2-menu__check" aria-hidden="true">{on ? <LuCheck /> : null}</span>
      <span>{children}</span>
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="v2-menu__sep" />;
}
