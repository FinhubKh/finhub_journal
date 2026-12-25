import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LuChevronDown, LuPanelLeftClose } from 'react-icons/lu';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { IconButton } from '../ui/IconButton';
import { NAV_SECTIONS, V2_DASHBOARD } from './nav';
import { NavIcon } from './navIcons';
import { useCoachUnread } from './useCoachUnread';
import './coachDot.css';

function SideLink({ item, dot = false }) {
  return (
    <NavLink
      to={item.path}
      end={Boolean(item.end)}
      className={({ isActive }) => `v2-navlink v2-navdot-host${isActive ? ' is-active' : ''}`}
    >
      <NavIcon id={item.id} />
      <span>{item.label}</span>
      {dot ? <span className="v2-navdot" role="img" aria-label="New debrief" /> : null}
    </NavLink>
  );
}

function SideGroup({ item }) {
  const { pathname } = useLocation();
  const isInside = pathname === item.path || pathname.startsWith(`${item.path}/`);
  const [open, setOpen] = useState(isInside);

  useEffect(() => {
    if (isInside) setOpen(true);
  }, [isInside]);

  const panelId = `v2-navsub-${item.id}`;

  return (
    <div className={`v2-navgroup${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className={`v2-navlink v2-navgroup__btn${isInside && !open ? ' is-active' : isInside ? ' is-parent-active' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <NavIcon id={item.id} />
        <span className="v2-navgroup__label">{item.label}</span>
        <LuChevronDown className="v2-navgroup__chev" aria-hidden="true" />
      </button>
      {open ? (
        <div id={panelId} className="v2-navsub" role="group" aria-label={item.label}>
          {item.children.map((child) => (
            <NavLink
              key={child.id}
              to={child.path}
              end={Boolean(child.end)}
              className={({ isActive }) => `v2-navsub__link${isActive ? ' is-active' : ''}`}
            >
              <NavIcon id={child.id} />
              <span>{child.label}</span>
            </NavLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function Sidebar({ onFold }) {
  const { user } = useAuth();
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';
  const coachUnread = useCoachUnread();

  return (
    <aside className="v2-side v2-glass" aria-label="Sidebar">
      <div className="v2-side__brand">
        <BrandLogo size="md" to={`${V2_DASHBOARD}/overview`} />
      </div>
      <nav className="v2-side__nav" aria-label="Primary">
        {NAV_SECTIONS.map((section, idx) => (
          <div key={section.id} className="v2-side__sec" role="group" aria-labelledby={`v2-sec-${section.id}`}>
            {idx > 0 ? <div className="v2-side__sec-head" id={`v2-sec-${section.id}`}>{section.label}</div> : (
              <div className="v2-side__sec-head v2-side__sec-head--first" id={`v2-sec-${section.id}`}>{section.label}</div>
            )}
            {section.items.map((item) => (
              item.children?.length
                ? <SideGroup key={item.id} item={item} />
                : <SideLink key={item.id} item={item} dot={item.id === 'coach' && coachUnread} />
            ))}
          </div>
        ))}
      </nav>
      <div className="v2-side__foot">
        <div className="v2-user">
          <div className="v2-user__name">{name || 'Trader'}</div>
          <div className="v2-user__mail">{email}</div>
        </div>
        <IconButton label="Fold sidebar into dock" onClick={onFold}>
          <LuPanelLeftClose aria-hidden="true" />
        </IconButton>
      </div>
    </aside>
  );
}
