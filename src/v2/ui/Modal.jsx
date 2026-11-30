import { useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LuX } from 'react-icons/lu';
import { modalStack } from '../lib/modalStack';
import { IconButton } from './IconButton';
import { V2PortalContext } from './portal';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Glass-styled dialog. Escape / scrim click / close button call onClose.
 * Focus moves into the dialog, Tab is trapped, and focus returns on close.
 * Only the top-most open Modal handles keys, so a dialog over a dialog closes on its own. Its
 * Escape is stopped in the capture phase, so document listeners of whatever is underneath
 * (classic modals embedded in v2) never see it.
 * Becomes a bottom sheet under 640px. size: 'md' | 'lg' | 'xl'.
 * An element with `data-autofocus` inside gets the initial focus (else the first focusable).
 * role: 'dialog' | 'alertdialog'. describedBy: id of the element that describes the dialog.
 * className goes on the scrim element (e.g. to raise a dialog's z-index).
 */
export default function Modal({
  open,
  onClose,
  title,
  size = 'md',
  footer,
  role = 'dialog',
  describedBy,
  className = '',
  children,
}) {
  const portalCtx = useContext(V2PortalContext);
  // Prefer the live portal target from V2Root; fall back to `.v2` so a modal that
  // opens before the ref callback commits (or after a remount) still paints.
  const target = portalCtx
    || (typeof document !== 'undefined' ? document.querySelector('.v2') : null);
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const token = {};
    modalStack.push(token);
    const previous = document.activeElement;
    const panel = panelRef.current;
    const focusables = () => [...(panel?.querySelectorAll(FOCUSABLE) ?? [])];
    (panel?.querySelector('[data-autofocus]') || focusables()[0] || panel)?.focus();

    function onKeyDown(e) {
      if (!modalStack.isTop(token)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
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

    // Capture phase: runs before any bubbling document listener, so stopPropagation above works.
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      modalStack.remove(token);
      previous?.focus?.();
    };
  }, [open]);

  if (!open || !target) return null;

  return createPortal(
    <div
      className={`v2-modal ${className}`.trim()}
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
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={describedBy}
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
