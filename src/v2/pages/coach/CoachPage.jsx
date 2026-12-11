import { useCallback, useMemo, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
import { chatErrorMessage, dailyArrivalTime, timezoneFallbackNote } from '../../../lib/coachView';
import useMediaQuery from '../../shell/useMediaQuery';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import CoachChat from './CoachChat';
import DebriefFeed from './DebriefFeed';
import { useCoachSettings } from './useCoachSettings';
import './coach.css';

const KINDS = [{ id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }];
const TABS = [{ id: 'debriefs', label: 'Debriefs' }, { id: 'chat', label: 'Chat' }];

function CoachOff({ onEnable, busy, arrivalTime }) {
  return (
    <GlassCard className="co-off" title="Your AI coach (beta)">
      <p>
        Turn it on and your coach writes a short debrief at {arrivalTime} the day after each day you trade, plus a
        weekly review on Saturday: what went well, your main mistake, and one thing to focus on next.
        You can also ask it anything about your trades.
      </p>
      <Button variant="primary" onClick={onEnable} disabled={busy}>Turn on coach</Button>
    </GlassCard>
  );
}

export default function CoachPage() {
  const { viewMode, activeAccountId, activeAccount } = useAppData();
  const { settings, error, reload, enable } = useCoachSettings();
  const [kind, setKind] = useState('daily');
  const [tab, setTab] = useState('debriefs');
  const [thread, setThread] = useState(null);
  const [focusChat, setFocusChat] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState('');
  const [notice, setNotice] = useState('');
  const wide = useMediaQuery('(min-width: 1024px)');
  const zone = settings?.timezone;
  // When the daily debrief arrives in the trader's zone (07:00 in Phnom Penh, 09:00 in Tokyo, ...), for the copy below.
  const arrivalTime = useMemo(() => dailyArrivalTime(zone), [zone]);
  const accountId = viewMode === 'account' ? activeAccountId : null;

  // A thread belongs to one account: ignore it (instead of resetting it) when the account changes.
  const activeThread = thread && thread.account_id === accountId ? thread : null;

  const askAbout = useCallback((debrief) => {
    setThread(debrief);
    setTab('chat');
    setFocusChat(true);
  }, []);
  const chatFocused = useCallback(() => setFocusChat(false), []);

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

  if (!accountId) {
    return (
      <div className="co-page">
        {notes}
        <GlassCard className="co-empty">
          <p>Pick one account in the account switcher to see its coach debriefs.</p>
        </GlassCard>
      </div>
    );
  }

  const feed = <DebriefFeed key={`${accountId}:${kind}`} accountId={accountId} kind={kind} onAsk={askAbout} timeZone={zone} />;
  const chat = (
    <CoachChat
      accountId={accountId}
      thread={activeThread}
      onThreadChange={setThread}
      autoFocus={focusChat}
      onFocused={chatFocused}
      wide={wide}
    />
  );

  return (
    <div className={`co-page${wide ? ' co-page--wide' : ''}`}>
      <header className="co-head">
        <p className="co-head__sub">
          {activeAccount?.name ? `${activeAccount.name}: a` : 'A'} debrief at {arrivalTime} the day after you trade, a weekly one on Saturday.
        </p>
        {wide || tab === 'debriefs' ? <Seg label="Debrief type" options={KINDS} value={kind} onChange={setKind} /> : null}
      </header>
      {notes}
      {wide ? (
        <div className="co-grid">
          <section className="co-feed" aria-label="Debriefs">{feed}</section>
          <section className="co-chat" aria-label="Coach chat">{chat}</section>
        </div>
      ) : (
        <>
          <Seg label="Coach view" options={TABS} value={tab} onChange={setTab} />
          {tab === 'debriefs' ? feed : chat}
        </>
      )}
    </div>
  );
}
