import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { chatErrorMessage, coachAccountId } from '../../../lib/coachView';
import { useSideChat } from '../../shell/SideChatContext';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import CopilotWorkspace from './CopilotWorkspace';
import { useCoachSettings } from './useCoachSettings';
import './coach.css';

export default function CoachPage() {
  const { viewMode, activeAccountId, tradingAccounts, dataLoading } = useAppData();
  const { settings, error, reload, save, enable } = useCoachSettings();
  const sideChat = useSideChat();

  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState('');
  const [langBusy, setLangBusy] = useState(false);
  const [localPicked, setLocalPicked] = useState(null);
  const autoEnabledRef = useRef(false);

  // Auto-enable on first visit so new users go straight into the chat without a gate.
  useEffect(() => {
    if (!settings || settings.saved || settings.enabled || autoEnabledRef.current) return;
    autoEnabledRef.current = true;
    setEnabling(true);
    enable()
      .catch((e) => setEnableError(chatErrorMessage(e)))
      .finally(() => setEnabling(false));
  }, [settings, enable]);

  // Close the floating side-chat when already on the full AI Advisor chat page.
  useEffect(() => {
    if (sideChat?.open) sideChat.closeChat();
  }, [sideChat]);

  const picked = sideChat ? sideChat.pickedAccountId : localPicked;
  const setPicked = useCallback((id) => {
    setLocalPicked(id);
    sideChat?.setScopeAccount(id);
  }, [sideChat]);

  const accountId = coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts, picked });
  const account = tradingAccounts.find((a) => a.id === accountId) || null;
  const canPickAccount = viewMode !== 'account' && tradingAccounts.length > 1;
  const accounts = useMemo(() => (canPickAccount ? tradingAccounts : null), [canPickAccount, tradingAccounts]);

  async function resumeAdvisor() {
    setEnabling(true);
    setEnableError('');
    try {
      await enable();
    } catch (e) {
      setEnableError(chatErrorMessage(e));
    } finally {
      setEnabling(false);
    }
  }

  async function switchLanguage(nextLang) {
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
      <GlassCard className="co-empty">
        <p className="co-error" role="alert">{error}</p>
        <Button onClick={reload}>Try again</Button>
      </GlassCard>
    );
  }

  if (!settings || (!settings.saved && enabling)) {
    return <Skeleton height={360} />;
  }

  if (settings.saved && !settings.enabled) {
    return (
      <div className="co-page">
        <GlassCard className="co-off" title="AI Advisor is paused">
          <p>Turn AI Advisor back on to chat about your trades, performance, and execution.</p>
          {enableError ? <p className="co-error" role="alert">{enableError}</p> : null}
          <Button variant="primary" onClick={resumeAdvisor} disabled={enabling}>
            {enabling ? 'Turning on…' : 'Resume AI Advisor'}
          </Button>
        </GlassCard>
      </div>
    );
  }

  if (!accountId && dataLoading) return <Skeleton height={360} />;
  if (!accountId) {
    return (
      <div className="co-page">
        <GlassCard className="co-empty">
          <p>Add a trading account to chat with AI Advisor.</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="co-workspace">
      <CopilotWorkspace
        accountId={accountId}
        accountName={account?.name || ''}
        accounts={accounts}
        onAccountChange={setPicked}
        language={settings.language === 'km' ? 'km' : 'en'}
        onLanguageChange={switchLanguage}
        languageBusy={langBusy}
      />
    </div>
  );
}
