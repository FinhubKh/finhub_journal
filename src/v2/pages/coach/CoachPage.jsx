import { useCallback, useMemo, useState } from 'react';
import { LuMessageSquare } from 'react-icons/lu';
import { useAppData } from '../../../context/AppDataContext';
import { chatErrorMessage, coachAccountId, dailyArrivalTime, timezoneFallbackNote } from '../../../lib/coachView';
import { useSideChat } from '../../shell/SideChatContext';
import useMediaQuery from '../../shell/useMediaQuery';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import AnalyzeDayBar from './AnalyzeDayBar';
import DebriefFeed from './DebriefFeed';
import PlaybookTab from './PlaybookTab';
import PreSessionCard from './PreSessionCard';
import { useCoachSettings } from './useCoachSettings';
import './coach.css';

const KINDS = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'playbook', label: 'Playbook' },
];

const LANGS = [
  { id: 'en', label: 'EN' },
  { id: 'km', label: 'ខ្មែរ' },
];

function CoachOff({ onEnable, busy, arrivalTime }) {
  return (
    <GlassCard className="co-off" title="Your AI Advisor (beta)">
      <p>
        Turn it on and your AI Advisor writes a short debrief at {arrivalTime} the day after each day you trade, plus a
        weekly review on Saturday: what went well, your main mistake, and one thing to focus on next.
        You can also ask it anything about your trades.
      </p>
      <Button variant="primary" onClick={onEnable} disabled={busy}>Turn on AI Advisor</Button>
    </GlassCard>
  );
}

export default function CoachPage() {
  const { viewMode, activeAccountId, tradingAccounts, dataLoading } = useAppData();
  const { settings, error, reload, save, enable } = useCoachSettings();
  const sideChat = useSideChat();
  const [kind, setKind] = useState('daily');
  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState('');
  const [langBusy, setLangBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [feedVersion, setFeedVersion] = useState(0); // bumped after an analysis so the feed reloads
  const [localPicked, setLocalPicked] = useState(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const zone = settings?.timezone;
  const arrivalTime = useMemo(() => dailyArrivalTime(zone), [zone]);

  const picked = sideChat ? sideChat.pickedAccountId : localPicked;
  const setPicked = useCallback((id) => {
    setLocalPicked(id);
    sideChat?.setScopeAccount(id);
  }, [sideChat]);

  const accountId = coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts, picked });
  const account = tradingAccounts.find((a) => a.id === accountId) || null;
  const pickAccount = viewMode !== 'account' && tradingAccounts.length > 1;
  const accountOptions = useMemo(() => tradingAccounts.map((a) => ({ value: a.id, label: a.name })), [tradingAccounts]);

  const handleLatest = useCallback((debrief) => {
    sideChat?.setLatestDebrief(debrief);
  }, [sideChat]);

  const askAbout = useCallback((debrief) => {
    sideChat?.openChat({ accountId, thread: debrief });
  }, [sideChat, accountId]);

  const askPrompt = useCallback((promptText) => {
    sideChat?.openChat({ accountId, prompt: promptText });
  }, [sideChat, accountId]);

  const analyzed = useCallback(() => setFeedVersion((v) => v + 1), []);

  async function turnOn() {
    setEnabling(true);
    setEnableError('');
    try {
      const { fellBack } = await enable();
      if (fellBack) setNotice(timezoneFallbackNote());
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
  if (!settings) return <Skeleton height={320} />;
  if (!settings.enabled) {
    return (
      <div className="co-page">
        <CoachOff onEnable={turnOn} busy={enabling} arrivalTime={arrivalTime} />
        {enableError ? <p className="co-error" role="alert">{enableError}</p> : null}
      </div>
    );
  }

  const notes = notice ? (
    <p className="co-notice" role="status">
      <span>{notice}</span>
      <Button onClick={() => setNotice('')}>Dismiss</Button>
    </p>
  ) : null;

  if (!accountId && dataLoading) return <Skeleton height={320} />;
  if (!accountId) {
    return (
      <div className="co-page">
        {notes}
        <GlassCard className="co-empty">
          <p>Add a trading account to get AI Advisor debriefs.</p>
        </GlassCard>
      </div>
    );
  }

  const feed = kind === 'playbook' ? (
    <PlaybookTab key={accountId} accountId={accountId} onAskPrompt={askPrompt} />
  ) : (
    <>
      <PreSessionCard key={`pre:${accountId}:${feedVersion}`} accountId={accountId} />
      {kind === 'daily' ? <AnalyzeDayBar key={accountId} accountId={accountId} onAsk={askAbout} onAnalyzed={analyzed} /> : null}
      <DebriefFeed key={`${accountId}:${kind}:${feedVersion}`} accountId={accountId} kind={kind} onAsk={askAbout} onLatest={handleLatest} timeZone={zone} />
    </>
  );

  const chatOpen = Boolean(sideChat?.open);
  return (
    <div className={`co-page${wide ? ' co-page--wide' : ''}`}>
      <header className="co-head">
        <div className="co-head__left">
          {pickAccount ? (
            <Select aria-label="Account" options={accountOptions} value={accountId} onChange={(e) => setPicked(e.target.value)} />
          ) : null}
          <p className="co-head__sub">
            {account?.name && !pickAccount ? `${account.name}: a` : 'A'} debrief at {arrivalTime} the day after you trade, a weekly one on Saturday.
          </p>
        </div>
        <div className="co-head__right">
          <Seg label="Debrief type" options={KINDS} value={kind} onChange={setKind} />
          <Seg
            label="AI Advisor language"
            options={LANGS}
            value={settings.language === 'km' ? 'km' : 'en'}
            onChange={switchLanguage}
          />
          {sideChat ? (
            <Button
              variant={chatOpen ? 'ghost' : 'primary'}
              className="co-chat-trigger"
              aria-expanded={chatOpen}
              aria-controls="co-sidechat"
              onClick={() => (chatOpen ? sideChat.closeChat() : sideChat.openChat({ accountId }))}
            >
              <LuMessageSquare aria-hidden="true" />
              <span>{chatOpen ? 'Close chat' : 'Ask AI Advisor'}</span>
            </Button>
          ) : null}
        </div>
      </header>
      {notes}
      <section className={`co-feed${wide ? '' : ' co-feed--narrow'}`} aria-label="Debriefs">
        {feed}
      </section>
    </div>
  );
}
