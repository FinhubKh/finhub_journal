import { useCallback, useEffect, useMemo, useState } from 'react';
import { analyzeDay, generateDebrief, getCoachCredits, getDailyDebrief, getTradeDays } from '../../../api/coach';
import { analyzeAction, analyzeErrorMessage, canRetry, chatErrorMessage, creditsLabel, tradeDayLabel } from '../../../lib/coachView';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import DebriefCard from './DebriefCard';

const REFUNDED_NOTE = "The coach didn't finish. Your credit is back; it will try again on its own.";

/** Daily tab: pick a trading day and have the coach analyze it now (1 credit; 3 a day). */
export default function AnalyzeDayBar({ accountId, onAsk, onAnalyzed }) {
  const [days, setDays] = useState(null); // null while loading
  const [credits, setCredits] = useState(null);
  const [picked, setPicked] = useState('');
  const [debrief, setDebrief] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadDays = useCallback(() => getTradeDays(accountId).then((rows) => {
    setDays(rows);
    return rows;
  }), [accountId]);
  const loadCredits = useCallback(() => getCoachCredits().then(setCredits).catch(() => {}), []);

  useEffect(() => {
    let alive = true;
    setDays(null);
    setPicked('');
    setDebrief(null);
    setMessage('');
    setLoadError('');
    loadDays()
      .then((rows) => alive && setPicked(rows[0]?.day || ''))
      .catch((e) => alive && setLoadError(chatErrorMessage(e)));
    loadCredits();
    return () => { alive = false; };
  }, [loadDays, loadCredits]);

  useEffect(() => {
    if (!picked) return undefined;
    let alive = true;
    setDebrief(null);
    getDailyDebrief(accountId, picked).then((row) => alive && setDebrief(row)).catch(() => {});
    return () => { alive = false; };
  }, [accountId, picked]);

  const options = useMemo(() => (days || []).map((row) => ({ value: row.day, label: tradeDayLabel(row) })), [days]);
  const action = analyzeAction({ debrief, credits, busy });

  async function analyze() {
    setBusy(true);
    setMessage('');
    if (debrief) setDebrief({ ...debrief, status: 'running' });
    try {
      const { debrief: row, credits: after } = await analyzeDay(accountId, picked);
      setDebrief(row);
      setCredits((prev) => (prev ? { ...prev, left: after.left } : prev));
      if (after.refunded) setMessage(REFUNDED_NOTE);
      loadDays().catch(() => {});
      onAnalyzed();
    } catch (e) {
      setMessage(analyzeErrorMessage(e));
      if (typeof e?.credits?.left === 'number') setCredits((prev) => (prev ? { ...prev, left: e.credits.left } : prev));
      getDailyDebrief(accountId, picked).then(setDebrief).catch(() => {});
    } finally {
      setBusy(false);
      loadCredits();
    }
  }

  const retry = useCallback(async (row) => {
    setMessage('');
    // Show the card as working at once (like the feed does): no second Retry press while this one runs.
    // The answers only apply while this row is still the picked day's card (the trader may pick another day).
    const apply = (next) => setDebrief((cur) => (cur?.id === row.id ? next : cur));
    apply({ ...row, status: 'running' });
    try {
      const next = await generateDebrief(row.id);
      apply(next);
      if (next) onAnalyzed(); // the feed below shows the same row: reload it too
      // A Retry that is not allowed yet (under a minute since the last try) comes back unchanged.
      if (next?.status === 'failed' && canRetry(next)) setMessage('Give it a minute, then try again.');
    } catch (e) {
      apply(row);
      setMessage(chatErrorMessage(e));
    }
  }, [onAnalyzed]);

  if (loadError) {
    return (
      <GlassCard className="co-analyze">
        <p className="co-error" role="alert">{loadError}</p>
      </GlassCard>
    );
  }
  if (days === null) return <Skeleton height={72} />;

  return (
    <GlassCard className="co-analyze" title="Analyze a day">
      {!days.length ? (
        <p className="co-analyze__note">No trades in the last 90 days on this account yet.</p>
      ) : (
        <div className="co-analyze__row">
          <Select aria-label="Trading day" options={options} value={picked} onChange={(e) => setPicked(e.target.value)} disabled={busy} />
          <Button variant="primary" onClick={analyze} disabled={action.disabled || !picked}>{action.label}</Button>
        </div>
      )}
      <p className="co-analyze__credits" aria-live="polite">{creditsLabel(credits)}</p>
      {message ? <p className="co-analyze__note" role="status">{message}</p> : null}
      {busy && !debrief?.content ? (
        <div className="co-analyze__writing">
          <Skeleton height={120} />
          <p className="co-analyze__note">Your coach is reading this day… about 20–50 seconds.</p>
        </div>
      ) : null}
      {debrief && !(busy && !debrief.content) ? <DebriefCard debrief={debrief} onAsk={onAsk} onRetry={retry} /> : null}
    </GlassCard>
  );
}
