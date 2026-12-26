import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LuLayoutGrid, LuPanelLeftOpen, LuX } from 'react-icons/lu';
import {
  ALL_NAV,
  MOBILE_DOCK_IDS,
  NAV_SECTIONS,
  PRIMARY_NAV,
  TRAILING_NAV,
  navItemForPath,
} from './nav';
import { NavIcon } from './navIcons';
import { useCoachUnread } from './useCoachUnread';
import useMediaQuery from './useMediaQuery';
import './coachDot.css';

const MOBILE_ITEMS = MOBILE_DOCK_IDS
  .map((id) => ALL_NAV.find((item) => item.id === id))
  .filter(Boolean);
const MOBILE_ID_SET = new Set(MOBILE_DOCK_IDS);

function DockLink({ item, dot = false, compact = false }) {
  return (
    <NavLink
      to={item.path}
      end={Boolean(item.end)}
      aria-label={dot ? `${item.label} (new debrief)` : item.label}
      title={item.label}
      className={({ isActive }) => `v2-dock__item v2-navdot-host${isActive ? ' is-active' : ''}${compact ? ' is-compact' : ''}`}
    >
      <NavIcon id={item.id} />
      <span className="v2-dock__label">{item.label}</span>
      {dot ? <span className="v2-navdot" aria-hidden="true" /> : null}
    </NavLink>
  );
}

/** Native <dialog> navigation sheet exposing every section & child route cleanly. */
function NavMoreSheet({ open, onClose, coachUnread }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const { pathname } = useLocation();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Close sheet automatically when navigating to a new route
  useEffect(() => {
    if (open) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Safari fallback for closedby="any" light dismiss (requires press & release outside)
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || ('closedBy' in HTMLDialogElement.prototype)) return undefined;
    let pressedOutside = false;
    const outside = (e) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e) => { pressedOutside = outside(e); };
    const onUp = (e) => { if (pressedOutside && outside(e)) el.close(); };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="v2-sheet"
      aria-labelledby={titleId}
      closedby="any"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
    >
      <header className="v2-sheet__head">
        <h1 id={titleId} className="v2-sheet__title">All sections</h1>
        <button
          type="button"
          className="v2-iconbtn"
          aria-label="Close navigation menu"
          onClick={() => dialogRef.current?.close()}
        >
          <LuX aria-hidden="true" />
        </button>
      </header>
      <nav className="v2-sheet__body" aria-label="All sections">
        {NAV_SECTIONS.map((sec) => (
          <div key={sec.id} className="v2-sheet__sec">
            <p className="v2-sheet__label">{sec.label}</p>
            <div className="v2-sheet__grid">
              {sec.items.flatMap((item) => (
                item.children?.length
                  ? item.children.map((child) => (
                    <NavLink
                      key={child.id}
                      to={child.path}
                      end={Boolean(child.end)}
                      className={({ isActive }) => `v2-sheet__link${isActive ? ' is-active' : ''}`}
                    >
                      <NavIcon id={child.id} />
                      <span className="v2-sheet__link-text">
                        <span>{child.label}</span>
                        <span className="v2-sheet__link-sub">{item.label}</span>
                      </span>
                    </NavLink>
                  ))
                  : (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      end={Boolean(item.end)}
                      className={({ isActive }) => `v2-sheet__link v2-navdot-host${isActive ? ' is-active' : ''}`}
                    >
                      <NavIcon id={item.id} />
                      <span className="v2-sheet__link-text">
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'coach' && coachUnread ? <span className="v2-navdot" aria-hidden="true" /> : null}
                    </NavLink>
                  )
              ))}
            </div>
          </div>
        ))}
      </nav>
    </dialog>
  );
}

/**
 * Floating dock.
 * - Mobile (< 768px): clean 5-item bar (4 primary destinations + "More" sheet reaching every child page).
 * - Desktop folded dock (>= 768px): floating icon dock with active indicator + "All" sheet + unfold button.
 */
export default function Dock({ onUnfold }) {
  const { pathname } = useLocation();
  const isCompact = useMediaQuery('(max-width: 767px)');
  const coachUnread = useCoachUnread();
  const activeId = navItemForPath(pathname)?.id ?? null;
  const moreIsActive = Boolean(activeId && !MOBILE_ID_SET.has(activeId));
  const [moreOpen, setMoreOpen] = useState(false);
  const dockRef = useRef(null);
  const [indicator, setIndicator] = useState(null);

  useLayoutEffect(() => {
    function measure() {
      const el = dockRef.current?.querySelector('.v2-dock__item.is-active');
      if (!el) {
        setIndicator(null);
        return;
      }
      setIndicator({ x: el.offsetLeft, w: el.offsetWidth });
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeId, isCompact, moreIsActive]);

  return (
    <>
      <nav ref={dockRef} className={`v2-dock v2-glass${isCompact ? ' v2-dock--mobile' : ''}`} aria-label="Primary">
        {indicator ? (
          <span
            className="v2-dock__ind"
            style={{ '--x': `${indicator.x}px`, '--w': `${indicator.w}px` }}
            aria-hidden="true"
          />
        ) : null}

        {isCompact ? (
          <>
            {MOBILE_ITEMS.map((item) => (
              <DockLink key={item.id} item={item} compact />
            ))}
            <button
              type="button"
              className={`v2-dock__item is-compact v2-navdot-host${moreIsActive ? ' is-active' : ''}`}
              aria-label="More sections"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(true)}
            >
              <LuLayoutGrid aria-hidden="true" />
              <span className="v2-dock__label">More</span>
              {coachUnread ? <span className="v2-navdot" aria-hidden="true" /> : null}
            </button>
          </>
        ) : (
          <>
            {PRIMARY_NAV.map((item) => <DockLink key={item.id} item={item} dot={item.id === 'coach' && coachUnread} />)}
            <span className="v2-dock__sep" aria-hidden="true" />
            {TRAILING_NAV.map((item) => <DockLink key={item.id} item={item} />)}
            <span className="v2-dock__sep" aria-hidden="true" />
            <button
              type="button"
              className="v2-dock__item"
              aria-label="All sections and subpages"
              title="All sections"
              onClick={() => setMoreOpen(true)}
            >
              <LuLayoutGrid aria-hidden="true" />
            </button>
            {onUnfold ? (
              <button type="button" className="v2-dock__item" aria-label="Unfold sidebar" title="Unfold sidebar" onClick={onUnfold}>
                <LuPanelLeftOpen aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </nav>
      <NavMoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} coachUnread={coachUnread} />
    </>
  );
}
