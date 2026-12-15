import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeDay, generateDebrief, getCoachCredits, getDailyDebrief, getTradeDays } from '../../../api/coach';
import {
  analyzeAction, analyzeErrorMessage, analyzeNote, canRetry, chatErrorMessage, creditsLabel, isWorking, tradeDayLabel,
} from '../../../lib/coachView';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import DebriefCard from './DebriefCard';

// Same pace as DebriefFeed's poll of its newest row.
const POLL_MS = 20_000;
const POLL_LIMIT_MS = 10 * 60_000;

/** Daily tab: pick a trading day and have the coach analyze it now (1 credit; 3 a day). */
export default function AnalyzeDayBar({ accountId, onAsk, onAnalyzed }) {
  const [days, setDays] = useState(null); // null while loading
  const [credits, setCredits] = useState(null);
  const [creditsFailed, setCreditsFailed] = useState(false);
  const [picked, setPicked] = useState('');
  const [debrief, setDebrief] = useState(null);
  const [dayState, setDayState] = useState('loading'); // the picked day's debrief: 'loading' | 'ok' | 'error'
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [capNote, setCapNote] = useState(''); // set once the day's press cap is hit: Analyze stays off on this bar
  const [loadError, setLoadError] = useState('');
  // The day the trader has picked right now. Every answer about a day (debrief load, poll, Retry) is applied only
  // if this still names the day it was asked for: a slow answer for day A must not land on day B's card.
  const pickedRef = useRef('');
  const pick = useCallback((day) => {
    pickedRef.current = day;
    setPicked(day);
  }, []);

  const loadDays = useCallback(() => getTradeDays(accountId).then((rows) => {
    setDays(rows);
    return rows;
  }), [accountId]);
  const loadCredits = useCallback(() => getCoachCredits()
    .then((next) => {
      setCredits(next);
      setCreditsFailed(false);
    })
    .catch(() => setCreditsFailed(true)), []);
  // quiet: refresh the card without going back to "loading" (after a refused press, the optimistic row is replaced).
  const loadDay = useCallback((day, { quiet = false } = {}) => {
    if (!quiet) setDayState('loading');
    return getDailyDebrief(accountId, day)
      .then((row) => {
        if (pickedRef.current !== day) return;
        setDebrief(row);
        setDayState('ok');
      })
      .catch(() => {
        if (pickedRef.current === day) setDayState('error');
      });
  }, [accountId]);

  useEffect(() => {
    let alive = true;
    setDays(null);
    pick('');
    setDebrief(null);
    setDayState('loading');
    setMessage('');
    setLoadError('');
    loadDays()
      .then((rows) => alive && pick(rows[0]?.day || ''))
      .catch((e) => alive && setLoadError(chatErrorMessage(e)));
    loadCredits();
    return () => { alive = false; };
  }, [loadDays, loadCredits, pick]);

  useEffect(() => {
    if (!picked) return undefined;
    setDebrief(null);
    loadDay(picked);
    return undefined;
  }, [picked, loadDay]);

  // Someone else may be writing the picked day (the cron, a worker retry, the other tab, a write this page lost
  // track of after a tab switch): look at that one row every 20s, not while the tab is hidden or while this bar's
  // own press runs, and give up after 10 minutes. When it finishes, the feed below and the day labels catch up.
  const workingId = !busy && debrief && isWorking(debrief) ? debrief.id : null;
  useEffect(() => {
    if (!workingId || !picked) return undefined;
    const day = picked;
    const startedAt = Date.now();
    let alive = true;
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= POLL_LIMIT_MS) {
        clearInterval(timer);
        return;
      }
      if (document.hidden) return;
      getDailyDebrief(accountId, day)
        .then((row) => {
          if (!alive || pickedRef.current !== day || !row) return;
          setDebrief(row);
          if (isWorking(row)) return;
          alive = false; // once
          clearInterval(timer);
          onAnalyzed();
          loadDays().catch(() => {});
        })
        .catch(() => {});
    }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [workingId, picked, accountId, onAnalyzed, loadDays]);

  const options = useMemo(() => (days || []).map((row) => ({ value: row.day, label: tradeDayLabel(row) })), [days]);
  // Not until this day's debrief is known: "Analyze" must not show for a day that already has one.
  const action = busy || dayState === 'ok'
    ? analyzeAction({ debrief, credits, busy })
    : { label: dayState === 'loading' ? 'Loading…' : 'Analyze', disabled: true };

  async function analyze() {
    const day = picked;
    const before = debrief;
    setBusy(true);
    setMessage('');
    if (before) setDebrief({ ...before, status: 'running' });
    try {
      const { debrief: row, credits: after } = await analyzeDay(accountId, day);
      if (pickedRef.current === day) {
        setDebrief(row);
        setMessage(analyzeNote({ debrief: row, refunded: after?.refunded === true }));
      }
      if (typeof after?.left === 'number') setCredits((prev) => (prev ? { ...prev, left: after.left } : prev));
      loadDays().catch(() => {});
      onAnalyzed();
    } catch (e) {
      const text = analyzeErrorMessage(e);
      setMessage(text);
      // Refused at the press cap while credits show as left: no more presses on this bar today.
      if (e?.code === 'no_credits' && e.credits?.left > 0) setCapNote(text);
      if (typeof e?.credits?.left === 'number') setCredits((prev) => (prev ? { ...prev, left: e.credits.left } : prev));
      // Drop the optimistic "running" row, then ask what is really stored.
      if (pickedRef.current === day) setDebrief(before);
      loadDay(day, { quiet: true });
    } finally {
      setBusy(false);
      loadCredits();
    }
  }

  const retry = useCallback(async (row) => {
    setMessage('');
    const day = pickedRef.current;
    // The answers only apply while this row is still the picked day's card (the trader may pick another day).
    const apply = (next) => {
      if (pickedRef.current === day) setDebrief((cur) => (cur?.id === row.id ? next : cur));
    };
    // Show the card as working at once (like the feed does): no second Retry press while this one runs.
    apply({ ...row, status: 'running' });
    try {
      const next = await generateDebrief(row.id);
      apply(next);
      if (pickedRef.current === day) {
        onAnalyzed(); // the feed below shows the same row: reload it too
        loadDays().catch(() => {});
        // A Retry that is not allowed yet (under a minute since the last try) comes back unchanged.
        if (next.status === 'failed' && canRetry(next)) setMessage('Give it a minute, then try again.');
      }
    } catch (e) {
      apply(row);
      if (pickedRef.current === day) setMessage(chatErrorMessage(e));
    }
  }, [onAnalyzed, loadDays]);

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
          <Select
            aria-label="Trading day"
            options={options}
            value={picked}
            onChange={(e) => {
              setMessage('');
              pick(e.target.value);
            }}
            disabled={busy}
          />
          <Button variant="primary" onClick={analyze} disabled={action.disabled || !picked || Boolean(capNote)}>{action.label}</Button>
        </div>
      )}
      <p className="co-analyze__credits" aria-live="polite">{creditsLabel(credits)}</p>
      {!credits && creditsFailed ? (
        <div className="co-more">
          <p className="co-error" role="alert">Couldn't load your credits.</p>
          <Button onClick={loadCredits}>Try again</Button>
        </div>
      ) : null}
      {picked && dayState === 'error' ? (
        <div className="co-more">
          <p className="co-error" role="alert">Couldn't load this day's debrief.</p>
          <Button onClick={() => loadDay(picked)}>Try again</Button>
        </div>
      ) : null}
      {message || capNote ? <p className="co-analyze__note" role="status">{message || capNote}</p> : null}
      {busy && !debrief?.content ? (
        <div className="co-analyze__writing">
          <Skeleton height={120} />
          <p className="co-analyze__note">Your AI Advisor is reading this day… about 20–50 seconds.</p>
        </div>
      ) : null}
      {debrief && !(busy && !debrief.content) ? <DebriefCard debrief={debrief} onAsk={onAsk} onRetry={retry} /> : null}
    </GlassCard>
  );
}
