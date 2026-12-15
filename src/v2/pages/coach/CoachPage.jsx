import { useCallback, useMemo, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { chatErrorMessage, coachAccountId, dailyArrivalTime, timezoneFallbackNote } from '../../../lib/coachView';
import useMediaQuery from '../../shell/useMediaQuery';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import AnalyzeDayBar from './AnalyzeDayBar';
import CoachChat from './CoachChat';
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
const TABS = [{ id: 'debriefs', label: 'Insights' }, { id: 'chat', label: 'Chat' }];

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
  const { settings, error, reload, enable } = useCoachSettings();
  const [kind, setKind] = useState('daily');
  const [tab, setTab] = useState('debriefs');
  const [thread, setThread] = useState(null);
  const [latestDebrief, setLatestDebrief] = useState(null);
  const [queuedPrompt, setQueuedPrompt] = useState(null);
  const [focusChat, setFocusChat] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState('');
  const [notice, setNotice] = useState('');
  const [feedVersion, setFeedVersion] = useState(0); // bumped after an analysis so the feed reloads
  // Account picked on this page in the all-accounts view (the switcher stays on all accounts).
  const [picked, setPicked] = useState(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  const zone = settings?.timezone;
  // When the daily debrief arrives in the trader's zone (07:00 in Phnom Penh, 09:00 in Tokyo, ...), for the copy below.
  const arrivalTime = useMemo(() => dailyArrivalTime(zone), [zone]);
  const accountId = coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts, picked });
  const account = tradingAccounts.find((a) => a.id === accountId) || null;
  // Debriefs are per account: in the all-accounts view, choose which one here.
  const pickAccount = viewMode !== 'account' && tradingAccounts.length > 1;
  const accountOptions = useMemo(() => tradingAccounts.map((a) => ({ value: a.id, label: a.name })), [tradingAccounts]);

  // A thread belongs to one account: ignore it (instead of resetting it) when the account changes.
  const activeThread = thread && thread.account_id === accountId ? thread : null;

  const askAbout = useCallback((debrief) => {
    setThread(debrief);
    setTab('chat');
    setFocusChat(true);
  }, []);
  const askPrompt = useCallback((promptText) => {
    setThread(null);
    setQueuedPrompt({ id: Date.now(), text: promptText });
    setTab('chat');
    setFocusChat(true);
  }, []);
  const promptConsumed = useCallback(() => setQueuedPrompt(null), []);
  const chatFocused = useCallback(() => setFocusChat(false), []);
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

  // Shown once, right after turning the coach on with a time zone the database did not know.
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
      <DebriefFeed key={`${accountId}:${kind}:${feedVersion}`} accountId={accountId} kind={kind} onAsk={askAbout} onLatest={setLatestDebrief} timeZone={zone} />
    </>
  );
  const activeLatest = latestDebrief && latestDebrief.account_id === accountId ? latestDebrief : null;
  const chat = (
    <CoachChat
      accountId={accountId}
      thread={activeThread}
      latestDebrief={activeLatest}
      queuedPrompt={queuedPrompt}
      onPromptConsumed={promptConsumed}
      onThreadChange={setThread}
      autoFocus={focusChat}
      onFocused={chatFocused}
      wide={wide}
    />
  );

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
        {wide || tab === 'debriefs' ? <Seg label="Debrief type" options={KINDS} value={kind} onChange={setKind} /> : null}
      </header>
      {notes}
      {wide ? (
        <div className="co-grid">
          <section className="co-feed" aria-label="Debriefs">{feed}</section>
          <section className="co-chat" aria-label="AI Advisor chat">{chat}</section>
        </div>
      ) : (
        <>
          <Seg label="AI Advisor view" options={TABS} value={tab} onChange={setTab} />
          {tab === 'debriefs' ? feed : chat}
        </>
      )}
    </div>
  );
}
