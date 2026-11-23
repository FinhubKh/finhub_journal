import { useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LuX } from 'react-icons/lu';
import { IconButton } from './IconButton';
import { V2PortalContext } from './portal';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Glass-styled dialog. Escape / scrim click / close button call onClose.
 * Focus moves into the dialog, Tab is trapped, and focus returns on close.
 * Becomes a bottom sheet under 640px. size: 'md' | 'lg' | 'xl'.
 * An element with `data-autofocus` inside gets the initial focus (else the first focusable).
 */
export default function Modal({ open, onClose, title, size = 'md', footer, children }) {
  const target = useContext(V2PortalContext);
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const panel = panelRef.current;
    const focusables = () => [...(panel?.querySelectorAll(FOCUSABLE) ?? [])];
    (panel?.querySelector('[data-autofocus]') || focusables()[0] || panel)?.focus();

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        closeRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!list.includes(active)) {
        // Focus is on the panel itself (or somewhere outside the list): pull it back in
        // instead of letting Tab walk out of the dialog.
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, [open]);

  if (!open || !target) return null;

  return createPortal(
    <div
      className="v2-modal"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        // Stop the browser's default mousedown focus change from stealing the focus
        // that closing (the effect cleanup) restores to the opener.
        e.preventDefault();
        closeRef.current?.();
      }}
    >
      <div
        ref={panelRef}
        className={`v2-modal__panel v2-modal__panel--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
      >
        {title ? (
          <header className="v2-modal__head">
            <h2 id={titleId}>{title}</h2>
            <IconButton label="Close" onClick={() => closeRef.current?.()}>
              <LuX aria-hidden="true" />
            </IconButton>
          </header>
        ) : null}
        <div className="v2-modal__body">{children}</div>
        {footer ? <footer className="v2-modal__foot">{footer}</footer> : null}
      </div>
    </div>,
    target,
  );
}
