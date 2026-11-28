import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LuPanelLeftOpen } from 'react-icons/lu';
import { PRIMARY_NAV, TRAILING_NAV, navItemForPath } from './nav';
import { NavIcon } from './navIcons';

function DockLink({ item }) {
  return (
    <NavLink
      to={item.path}
      aria-label={item.label}
      title={item.label}
      className={({ isActive }) => `v2-dock__item${isActive ? ' is-active' : ''}`}
    >
      <NavIcon id={item.id} />
      <span className="v2-dock__label">{item.label}</span>
    </NavLink>
  );
}

/** Floating icon dock. `onUnfold` is passed only on desktop, where the sidebar can come back. */
export default function Dock({ onUnfold }) {
  const { pathname } = useLocation();
  const activeId = navItemForPath(pathname)?.id ?? null;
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
  }, [activeId]);

  return (
    <nav ref={dockRef} className="v2-dock v2-glass" aria-label="Main navigation">
      {indicator ? (
        <span
          className="v2-dock__ind"
          style={{ '--x': `${indicator.x}px`, '--w': `${indicator.w}px` }}
          aria-hidden="true"
        />
      ) : null}
      {PRIMARY_NAV.map((item) => <DockLink key={item.id} item={item} />)}
      <span className="v2-dock__sep" aria-hidden="true" />
      {TRAILING_NAV.map((item) => <DockLink key={item.id} item={item} />)}
      {onUnfold ? (
        <>
          <span className="v2-dock__sep" aria-hidden="true" />
          <button type="button" className="v2-dock__item" aria-label="Unfold sidebar" title="Unfold sidebar" onClick={onUnfold}>
            <LuPanelLeftOpen aria-hidden="true" />
          </button>
        </>
      ) : null}
    </nav>
  );
}
