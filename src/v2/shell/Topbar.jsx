import { useRef } from 'react';
import { LuMessageSquare, LuSearch } from 'react-icons/lu';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppData } from '../../context/AppDataContext';
import { useAuth } from '../../context/AuthContext';
import { useRovingToolbar } from '../lib/useRovingToolbar';
import AccountSwitcher from '../shared/AccountSwitcher';
import { SIAC_ENABLED } from '../../lib/siacView';
import RiskPill from '../shared/RiskPill';
import SyncButton from '../shared/SyncButton';
import { IconButton } from '../ui/IconButton';
import AccountMenu from './AccountMenu';
import PlanChip from './PlanChip';
import { useSideChat } from './SideChatContext';
import { V2_DASHBOARD, topbarShortTitleForPath, topbarTitleForPath } from './nav';

const CONTROL_ITEMS = SIAC_ENABLED
  ? ':scope > .v2-top__acct .v2-menu__trigger, :scope > .hc-pill, :scope > .hc-sync .v2-btn'
  : ':scope > .v2-top__acct .v2-menu__trigger, :scope > .hc-sync .v2-btn';

export default function Topbar({ onOpenCommand }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeAccount } = useAppData();
  const sideChat = useSideChat();
  const controlsRef = useRef(null);

  useRovingToolbar(controlsRef, CONTROL_ITEMS);

  const title = topbarTitleForPath(pathname);
  const shortTitle = topbarShortTitleForPath(pathname);
  const isTradeTerminal = pathname === `${V2_DASHBOARD}/chart` || pathname.startsWith(`${V2_DASHBOARD}/chart/`);
  const name = user?.user_metadata?.display_name || '';
  const email = user?.email || '';

  function handleOpenSiac() {
    const overviewSiac = document.getElementById('v2-overview-siac');
    if (overviewSiac) {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      overviewSiac.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      overviewSiac.focus({ preventScroll: true });
      return;
    }
    if (activeAccount?.id) navigate(`${V2_DASHBOARD}/accounts/${activeAccount.id}`);
  }

  return (
    <header className="v2-top">
      <h1 className="v2-top__title" title={title}>
        <span className="v2-top__title-full">{title}</span>
        <span className="v2-top__title-short">{shortTitle}</span>
      </h1>

      {!isTradeTerminal ? (
        <div
          ref={controlsRef}
          className="v2-top__controls"
          role="toolbar"
          focusgroup="toolbar wrap"
          aria-label="Account controls"
        >
          <div className="v2-top__acct">
            <AccountSwitcher variant="toolbar" />
          </div>
          {SIAC_ENABLED ? <RiskPill onClick={handleOpenSiac} /> : null}
          <SyncButton variant="toolbar" />
        </div>
      ) : null}

      <div className="v2-top__util">
        {isTradeTerminal ? <div id="v2-top-terminal-slot" className="v2-top__term-slot" /> : null}
        {onOpenCommand ? (
          <button
            type="button"
            className="v2-cmd-btn"
            aria-label="Quick search and commands (⌘K)"
            title="Quick search (⌘K)"
            onClick={onOpenCommand}
          >
            <LuSearch aria-hidden="true" />
            <span className="v2-cmd-btn__label">Search</span>
            <kbd className="v2-cmd-btn__kbd">⌘K</kbd>
          </button>
        ) : null}
        {sideChat ? (
          <IconButton
            label={sideChat.open ? 'Close AI Advisor chat (⌘J)' : 'Ask AI Advisor (⌘J)'}
            active={sideChat.open}
            aria-expanded={sideChat.open}
            aria-controls="co-sidechat"
            onClick={sideChat.toggleChat}
          >
            <LuMessageSquare />
          </IconButton>
        ) : null}
        <PlanChip />
        <AccountMenu name={name} email={email} />
      </div>
    </header>
  );
}
