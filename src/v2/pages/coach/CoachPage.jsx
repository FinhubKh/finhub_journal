import { useCallback, useEffect, useState } from 'react';
import { useAppData } from '../../../context/AppDataContext';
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

function CoachOff({ onEnable, busy }) {
  return (
    <GlassCard className="co-off" title="Your AI coach (beta)">
      <p>
        Turn it on and your coach writes a short debrief the morning after each day you trade, plus a
        weekly review on Saturday: what went well, your main mistake, and one thing to focus on next.
        You can also ask it anything about your trades.
      </p>
      <Button variant="primary" onClick={onEnable} disabled={busy}>Turn on coach</Button>
    </GlassCard>
  );
}

export default function CoachPage() {
  const { viewMode, activeAccountId, activeAccount } = useAppData();
  const { settings, error, save } = useCoachSettings();
  const [kind, setKind] = useState('daily');
  const [tab, setTab] = useState('debriefs');
  const [thread, setThread] = useState(null);
  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState('');
  const wide = useMediaQuery('(min-width: 1024px)');
  const accountId = viewMode === 'account' ? activeAccountId : null;

  useEffect(() => { setThread(null); }, [accountId]);

  const askAbout = useCallback((debrief) => {
    setThread(debrief);
    setTab('chat');
  }, []);

  async function enable() {
    setEnabling(true);
    setEnableError('');
    try {
      await save({ enabled: true });
    } catch (e) {
      setEnableError(e.message);
    } finally {
      setEnabling(false);
    }
  }

  if (error) return <p className="co-error" role="alert">{error}</p>;
  if (!settings) return <Skeleton height={320} />;
  if (!settings.enabled) {
    return (
      <div className="co-page">
        <CoachOff onEnable={enable} busy={enabling} />
        {enableError ? <p className="co-error" role="alert">{enableError}</p> : null}
      </div>
    );
  }
  if (!accountId) {
    return (
      <GlassCard className="co-empty">
        <p>Pick one account in the account switcher to see its coach debriefs.</p>
      </GlassCard>
    );
  }

  const feed = <DebriefFeed key={`${accountId}:${kind}`} accountId={accountId} kind={kind} onAsk={askAbout} />;
  const chat = <CoachChat accountId={accountId} thread={thread} onThreadChange={setThread} />;

  return (
    <div className={`co-page${wide ? ' co-page--wide' : ''}`}>
      <header className="co-head">
        <p className="co-head__sub">
          {activeAccount?.name ? `${activeAccount.name}: a` : 'A'} debrief the morning after you trade, a weekly one on Saturday.
        </p>
        {wide || tab === 'debriefs' ? <Seg label="Debrief type" options={KINDS} value={kind} onChange={setKind} /> : null}
      </header>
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
