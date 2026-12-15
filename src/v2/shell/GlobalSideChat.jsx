import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { LuX } from 'react-icons/lu';
import { chatErrorMessage } from '../../lib/coachView';
import { useCoachSettings } from '../pages/coach/useCoachSettings';
import { Button } from '../ui/Button';
import GlassCard from '../ui/GlassCard';
import { IconButton } from '../ui/IconButton';
import Skeleton from '../ui/Skeleton';
import { useSideChat } from './SideChatContext';
import '../pages/coach/coach.css';
import './sideChat.css';

const CoachChat = lazy(() => import('../pages/coach/CoachChat'));

function SideChatContent({ wide }) {
  const sideChat = useSideChat();
  const { settings, error, reload, save, enable } = useCoachSettings();
  const [enabling, setEnabling] = useState(false);
  const [enableErr, setEnableErr] = useState('');
  const [langBusy, setLangBusy] = useState(false);

  async function handleEnable() {
    setEnabling(true);
    setEnableErr('');
    try {
      await enable();
    } catch (e) {
      setEnableErr(chatErrorMessage(e));
    } finally {
      setEnabling(false);
    }
  }

  async function handleLanguageChange(nextLang) {
    if (!settings || settings.language === nextLang || langBusy) return;
    setLangBusy(true);
    try {
      await save({ language: nextLang });
    } catch {
      /* ignore */
    } finally {
      setLangBusy(false);
    }
  }

  if (error) {
    return (
      <GlassCard
        className="co-chatcard"
        title="Ask your AI Advisor"
        actions={<IconButton label="Close AI Advisor chat" onClick={sideChat.closeChat}><LuX /></IconButton>}
      >
        <p className="co-error" role="alert">{error}</p>
        <Button onClick={reload}>Try again</Button>
      </GlassCard>
    );
  }

  if (!settings) {
    return (
      <GlassCard
        className="co-chatcard"
        title="Ask your AI Advisor"
        actions={<IconButton label="Close AI Advisor chat" onClick={sideChat.closeChat}><LuX /></IconButton>}
      >
        <Skeleton height={220} />
      </GlassCard>
    );
  }

  if (!settings.enabled) {
    return (
      <GlassCard
        className="co-chatcard"
        title="Ask your AI Advisor"
        actions={<IconButton label="Close AI Advisor chat" onClick={sideChat.closeChat}><LuX /></IconButton>}
      >
        <div className="co-body">
          <p className="co-hint">
            Turn on AI Advisor to chat about your trades, behavioral leaks, pre-session plans, and prop readiness from any page.
          </p>
          {enableErr ? <p className="co-error" role="alert">{enableErr}</p> : null}
          <div>
            <Button variant="primary" onClick={handleEnable} disabled={enabling}>
              {enabling ? 'Turning on…' : 'Turn on AI Advisor'}
            </Button>
          </div>
        </div>
      </GlassCard>
    );
  }

  if (!sideChat.accountId) {
    return (
      <GlassCard
        className="co-chatcard"
        title="Ask your AI Advisor"
        actions={<IconButton label="Close AI Advisor chat" onClick={sideChat.closeChat}><LuX /></IconButton>}
      >
        <p className="co-hint">Add a trading account first to ask your AI Advisor about your performance.</p>
      </GlassCard>
    );
  }

  return (
    <Suspense
      fallback={(
        <GlassCard
          className="co-chatcard"
          title="Ask your AI Advisor"
          actions={<IconButton label="Close AI Advisor chat" onClick={sideChat.closeChat}><LuX /></IconButton>}
        >
          <Skeleton height={260} />
        </GlassCard>
      )}
    >
      <CoachChat
        accountId={sideChat.accountId}
        accountName={sideChat.account?.name || ''}
        accounts={sideChat.canPickAccount ? sideChat.accounts : null}
        onAccountChange={sideChat.setScopeAccount}
        language={settings.language || 'en'}
        onLanguageChange={handleLanguageChange}
        languageBusy={langBusy}
        thread={sideChat.thread}
        latestDebrief={sideChat.latestDebrief}
        queuedPrompt={sideChat.queuedPrompt}
        onPromptConsumed={sideChat.consumePrompt}
        onThreadChange={sideChat.setThread}
        onClose={sideChat.closeChat}
        autoFocus={sideChat.focusChat}
        onFocused={sideChat.markFocused}
        wide={wide}
      />
    </Suspense>
  );
}

/** Right-side native <dialog> drawer on viewports < 1024px. */
function NarrowSideChatDrawer({ open, onClose, children }) {
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  const isOutsideSheet = (e) => {
    const sheet = sheetRef.current;
    if (!sheet) return false;
    const r = sheet.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={dialogRef}
      id="co-sidechat"
      className="co-drawer"
      aria-label="Ask your AI Advisor"
      closedby="any"
      onClose={() => { if (open) onClose(); }}
      onPointerDown={(e) => { pressedOutside.current = isOutsideSheet(e); }}
      onPointerUp={(e) => { if (pressedOutside.current && isOutsideSheet(e)) onClose(); }}
    >
      <div ref={sheetRef} className="co-drawer__sheet">
        {open ? children : null}
      </div>
    </dialog>
  );
}

/** Global docked right side-chat (desktop >=1024px) or native top-layer right drawer (<1024px). */
export default function GlobalSideChat({ isDesktop }) {
  const sideChat = useSideChat();
  if (!sideChat) return null;

  if (isDesktop) {
    if (!sideChat.open) return null;
    return (
      <aside
        id="co-sidechat"
        className="v2-sidechat"
        aria-label="AI Advisor side chat"
        onKeyDown={(e) => { if (e.key === 'Escape') sideChat.closeChat(); }}
      >
        <SideChatContent wide />
      </aside>
    );
  }

  return (
    <NarrowSideChatDrawer open={sideChat.open} onClose={sideChat.closeChat}>
      <SideChatContent wide={false} />
    </NarrowSideChatDrawer>
  );
}
