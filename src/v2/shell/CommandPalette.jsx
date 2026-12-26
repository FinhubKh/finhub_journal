import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LuCheck,
  LuCornerDownLeft,
  LuLayers,
  LuMessageSquare,
  LuMoon,
  LuPanelLeft,
  LuSearch,
  LuSun,
  LuX,
} from 'react-icons/lu';
import { useAppData } from '../../context/AppDataContext';
import { useTheme } from '../../context/ThemeContext';
import { PORTFOLIO_OPTION } from '../../lib/accountSwitcher';
import BrokerLogo from '../shared/BrokerLogo';
import { filterCommands, groupCommands } from './commandPaletteModel';
import { ALL_DESTINATIONS } from './nav';
import { NavIcon } from './navIcons';
import { useSideChat } from './SideChatContext';
import './commandPalette.css';

/**
 * Global ⌘K / Ctrl+K command palette built on native <dialog>.
 * Navigates across every page/subpage, switches accounts, and triggers common workspace actions.
 */
export default function CommandPalette({ open, onClose, onToggleNav, navMode }) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const titleId = useId();
  const listId = useId();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { theme, setTheme } = useTheme();
  const {
    tradingAccounts,
    viewMode,
    activeAccountId,
    setViewMode,
    setActiveAccountId,
  } = useAppData();
  const sideChat = useSideChat();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const isDark = theme === 'dark';

  const allItems = useMemo(() => {
    const pages = ALL_DESTINATIONS.map((dest) => ({
      id: `nav:${dest.id}`,
      category: 'Pages',
      label: dest.label,
      group: dest.group,
      keywords: dest.keywords,
      kind: 'nav',
      iconId: dest.iconId,
      active: pathname === dest.path,
      run: () => navigate(dest.path),
    }));

    const accounts = [
      {
        id: 'acct:portfolio',
        category: 'Accounts',
        label: PORTFOLIO_OPTION.title,
        group: PORTFOLIO_OPTION.subtitle,
        keywords: 'all accounts portfolio combined switch view',
        kind: 'portfolio',
        active: viewMode === 'portfolio',
        run: () => setViewMode('portfolio'),
      },
      ...tradingAccounts.map((a) => ({
        id: `acct:${a.id}`,
        category: 'Accounts',
        label: a.name,
        group: [a.broker, a.platform?.toUpperCase()].filter(Boolean).join(' · ') || 'Trading account',
        keywords: `account switch ${a.name} ${a.broker || ''} ${a.metaapi_server || ''} ${a.platform || ''}`.toLowerCase(),
        kind: 'account',
        account: a,
        active: viewMode === 'account' && activeAccountId === a.id,
        run: () => setActiveAccountId(a.id),
      })),
    ];

    const actions = [
      {
        id: 'act:theme',
        category: 'Actions',
        label: isDark ? 'Switch to Light mode' : 'Switch to Dark mode',
        group: 'Appearance',
        keywords: 'theme dark light mode appearance color scheme',
        kind: 'theme',
        run: () => setTheme(isDark ? 'light' : 'dark'),
      },
    ];

    if (sideChat) {
      actions.push({
        id: 'act:coach',
        category: 'Actions',
        label: sideChat.open ? 'Close AI Advisor chat' : 'Open AI Advisor chat',
        group: '⌘J',
        keywords: 'ai advisor coach chat assistant ask',
        kind: 'coach',
        run: () => sideChat.toggleChat(),
      });
    }

    if (onToggleNav) {
      actions.push({
        id: 'act:nav-mode',
        category: 'Actions',
        label: navMode === 'side' ? 'Fold sidebar into bottom dock' : 'Unfold sidebar',
        group: 'Layout',
        keywords: 'sidebar dock navigation layout fold unfold',
        kind: 'layout',
        run: () => onToggleNav(),
      });
    }

    return [...pages, ...accounts, ...actions];
  }, [
    pathname,
    navigate,
    tradingAccounts,
    viewMode,
    activeAccountId,
    setViewMode,
    setActiveAccountId,
    isDark,
    setTheme,
    sideChat,
    onToggleNav,
    navMode,
  ]);

  const filtered = useMemo(() => filterCommands(allItems, query), [allItems, query]);
  const grouped = useMemo(() => groupCommands(filtered), [filtered]);
  const clampedIndex = filtered.length ? Math.min(activeIndex, filtered.length - 1) : -1;

  // Open / close native <dialog>
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      setQuery('');
      setActiveIndex(0);
      el.showModal();
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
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

  // Keep highlighted option visible when navigating by keyboard
  useEffect(() => {
    if (!open || clampedIndex < 0) return;
    const item = filtered[clampedIndex];
    if (!item) return;
    const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(item.id)
      : String(item.id).replace(/"/g, '\\"');
    const row = listRef.current?.querySelector(`[data-cmd-id="${safeId}"]`);
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [open, clampedIndex, filtered]);

  function execute(item) {
    if (!item) return;
    dialogRef.current?.close();
    item.run();
  }

  function handleKeyDown(e) {
    if (!filtered.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(filtered.length - 1);
    } else if (e.key === 'Enter' && clampedIndex >= 0) {
      e.preventDefault();
      execute(filtered[clampedIndex]);
    }
  }

  function renderIcon(item) {
    if (item.kind === 'nav') return <NavIcon id={item.iconId} />;
    if (item.kind === 'portfolio') return <LuLayers aria-hidden="true" />;
    if (item.kind === 'account') {
      return (
        <BrokerLogo
          broker={item.account?.broker}
          name={item.account?.name}
          server={item.account?.metaapi_server}
          size={18}
          className="v2-cmd__logo"
        />
      );
    }
    if (item.kind === 'theme') return isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />;
    if (item.kind === 'coach') return <LuMessageSquare aria-hidden="true" />;
    if (item.kind === 'layout') return <LuPanelLeft aria-hidden="true" />;
    return <LuSearch aria-hidden="true" />;
  }

  const activeItem = clampedIndex >= 0 ? filtered[clampedIndex] : null;
  let runningIdx = 0;

  return (
    <dialog
      ref={dialogRef}
      className="v2-cmd"
      aria-labelledby={titleId}
      closedby="any"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
    >
      <h1 id={titleId} className="sr-only">Quick search and commands</h1>

      <div className="v2-cmd__bar">
        <LuSearch className="v2-cmd__search-ic" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="v2-cmd__input"
          placeholder="Jump to page, switch account, or run action…"
          aria-label="Search pages, accounts, or actions"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeItem ? `${listId}-${activeItem.id}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="v2-iconbtn v2-cmd__close"
          aria-label="Close command palette"
          onClick={() => dialogRef.current?.close()}
        >
          <LuX aria-hidden="true" />
        </button>
      </div>

      <div ref={listRef} id={listId} className="v2-cmd__list" role="listbox" aria-label="Search results">
        {grouped.length === 0 ? (
          <p className="v2-cmd__empty">No matches for “{query}”.</p>
        ) : (
          grouped.map(({ category, items }) => (
            <div key={category} className="v2-cmd__group" role="group" aria-label={category}>
              <p className="v2-cmd__cat" aria-hidden="true">{category}</p>
              {items.map((item) => {
                const idx = runningIdx;
                runningIdx += 1;
                const selected = idx === clampedIndex;
                return (
                  <button
                    key={item.id}
                    id={`${listId}-${item.id}`}
                    data-cmd-id={item.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`v2-cmd__item${selected ? ' is-selected' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => execute(item)}
                  >
                    <span className="v2-cmd__ic">{renderIcon(item)}</span>
                    <span className="v2-cmd__text">
                      <span className="v2-cmd__label">{item.label}</span>
                      {item.group ? <span className="v2-cmd__sub">{item.group}</span> : null}
                    </span>
                    {item.active ? (
                      <span className="v2-cmd__active" aria-label="Active">
                        <LuCheck aria-hidden="true" />
                      </span>
                    ) : selected ? (
                      <span className="v2-cmd__enter" aria-hidden="true">
                        <LuCornerDownLeft />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      <footer className="v2-cmd__foot" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
        <span><kbd>↵</kbd> Select</span>
        <span><kbd>Esc</kbd> Close</span>
      </footer>
    </dialog>
  );
}
