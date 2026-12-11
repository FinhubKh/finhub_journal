import { useCallback, useEffect, useRef, useState } from 'react';
import { generateDebrief, getDebrief, listDebriefs } from '../../../api/coach';
import { canRetry, chatErrorMessage, debriefView, isWorking } from '../../../lib/coachView';
import { singleFlight } from '../../../lib/singleFlight';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import DebriefCard from './DebriefCard';

const PAGE = 10;
const POLL_MS = 20_000;
const POLL_LIMIT_MS = 10 * 60_000;

// One /generate per debrief across the whole page, shared by every feed instance and by Retry. The
// feed remounts when the trader switches Daily/Weekly or tabs (and React runs effects twice in dev);
// a second call for a row someone else is already writing is refused and would answer with the
// unchanged "running" row. Waiting on the same promise gives every caller the finished row.
const writeDebrief = singleFlight(generateDebrief);

export default function DebriefFeed({ accountId, kind, onAsk }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [error, setError] = useState('');
  const loadingMore = useRef(false);
  const sentinel = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    listDebriefs({ accountId, kind, limit: PAGE })
      .then((rows) => {
        if (!alive) return;
        setItems(rows);
        setHasMore(rows.length === PAGE);
      })
      .catch((e) => alive && setLoadError(chatErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [accountId, kind, reloadKey]);

  const loadOlder = useCallback(async () => {
    if (loadingMore.current || !items.length) return;
    loadingMore.current = true;
    try {
      const rows = await listDebriefs({ accountId, kind, before: items[items.length - 1].period_start, limit: PAGE });
      setItems((prev) => [...prev, ...rows]);
      setHasMore(rows.length === PAGE);
    } catch {
      setOlderFailed(true);
    } finally {
      loadingMore.current = false;
    }
  }, [accountId, kind, items]);

  useEffect(() => {
    const el = sentinel.current;
    if (!hasMore || olderFailed || !el) return undefined;
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loadOlder(); });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, olderFailed, loadOlder]);

  const replace = useCallback((row) => {
    if (row) setItems((prev) => prev.map((d) => (d.id === row.id ? { ...d, ...row } : d)));
  }, []);

  // A polled row can be older than the answer a /generate call already put in: take it only while the card still waits.
  const replaceWhileWorking = useCallback((row) => {
    if (row) setItems((prev) => prev.map((d) => (d.id === row.id && isWorking(d) ? { ...d, ...row } : d)));
  }, []);

  // Don't make the trader wait for the cron: write the newest debrief now if it is still queued.
  const pendingTopId = items[0] && debriefView(items[0]) === 'working' ? items[0].id : null;
  useEffect(() => {
    if (!pendingTopId) return;
    writeDebrief(pendingTopId).then(replace).catch(() => {});
  }, [pendingTopId, replace]);

  // The worker may finish the newest debrief (a first write or a rewrite) while the page is open:
  // look at that one row every 20s, not while the tab is hidden, and give up after 10 minutes.
  const pollId = items[0] && isWorking(items[0]) ? items[0].id : null;
  useEffect(() => {
    if (!pollId) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= POLL_LIMIT_MS) {
        clearInterval(timer);
        return;
      }
      if (document.hidden) return;
      getDebrief(pollId).then(replaceWhileWorking).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pollId, replaceWhileWorking]);

  const retry = useCallback(async (debrief) => {
    setError('');
    replace({ id: debrief.id, status: 'running' });
    try {
      const row = await writeDebrief(debrief.id);
      replace(row);
      // A Retry that is not allowed yet (under a minute since the last try, or all tries used) comes back unchanged.
      if (row?.status === 'failed') {
        setError(canRetry(row) ? 'Coach could not write this one yet. Try again in a minute.' : "Coach couldn't write this one.");
      }
    } catch (e) {
      replace({ id: debrief.id, status: 'failed' });
      setError(chatErrorMessage(e));
    }
  }, [replace]);

  if (loading) return <Skeleton height={280} />;
  if (loadError) {
    return (
      <GlassCard className="co-empty">
        <p className="co-error" role="alert">{loadError}</p>
        <Button onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
      </GlassCard>
    );
  }
  return (
    <div className="co-feed__list">
      {error ? <p className="co-error" role="alert">{error}</p> : null}
      {!items.length ? (
        <GlassCard className="co-empty">
          <p>
            {kind === 'weekly'
              ? 'No weekly debriefs yet. Your first one appears on the Saturday after a week you traded.'
              : 'Your first debrief appears the morning after your next trading day.'}
          </p>
        </GlassCard>
      ) : null}
      {items.map((d) => <DebriefCard key={d.id} debrief={d} onAsk={onAsk} onRetry={retry} />)}
      {hasMore && !olderFailed ? <div ref={sentinel} className="co-sentinel" aria-hidden="true" /> : null}
      {olderFailed ? (
        <div className="co-more">
          <p className="co-error">Couldn't load older debriefs.</p>
          <Button onClick={() => setOlderFailed(false)}>Try again</Button>
        </div>
      ) : null}
    </div>
  );
}
