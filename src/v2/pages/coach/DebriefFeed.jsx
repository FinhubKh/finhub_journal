import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { generateDebrief, getDebrief, listDebriefs } from '../../../api/coach';
import { canRetry, chatErrorMessage, dailyArrivalTime, isNotOlder, newestWorkingId } from '../../../lib/coachView';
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

export default function DebriefFeed({ accountId, kind, onAsk, onLatest, timeZone }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [retryErrors, setRetryErrors] = useState({}); // debrief id -> why its Retry did not work, shown on that card
  const loadingMore = useRef(false);
  const sentinel = useRef(null);
  const arrivalTime = useMemo(() => dailyArrivalTime(timeZone), [timeZone]); // for the empty-feed copy

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    listDebriefs({ accountId, kind, limit: PAGE })
      .then((rows) => {
        if (!alive) return;
        setItems(rows);
        setHasMore(rows.length === PAGE);
        onLatest?.(rows.find((r) => r.status === 'ready') || rows[0] || null);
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

  // Answers arrive out of order: a /generate answer is a snapshot from when the request began, so it can land
  // after the poll has already shown the finished row. A row replaces the card only if it is not older than it.
  const replace = useCallback((row) => {
    if (row) setItems((prev) => prev.map((d) => (d.id === row.id && isNotOlder(row, d) ? { ...d, ...row } : d)));
  }, []);

  // The newest debrief may still be waiting for the worker: a first write (pending), or a rewrite of a day whose
  // trades synced late (stale, which still shows its old text with an "updating" note).
  const workingId = newestWorkingId(items);

  // Don't make the trader wait for the cron: write that debrief now. writeDebrief is shared (see above), and
  // this runs again only when the newest row changes, so a rewrite that fails and stays stale is not re-sent.
  useEffect(() => {
    if (!workingId) return;
    writeDebrief(workingId).then(replace).catch(() => {});
  }, [workingId, replace]);

  // The worker may finish it (a first write or a rewrite) while the page is open:
  // look at that one row every 20s, not while the tab is hidden, and give up after 10 minutes.
  useEffect(() => {
    if (!workingId) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= POLL_LIMIT_MS) {
        clearInterval(timer);
        return;
      }
      if (document.hidden) return;
      getDebrief(workingId).then(replace).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [workingId, replace]);

  const retry = useCallback(async (debrief) => {
    const id = debrief.id;
    const say = (text) => setRetryErrors((prev) => ({ ...prev, [id]: text }));
    say('');
    replace({ id, status: 'running' });
    try {
      const row = await writeDebrief(id);
      replace(row);
      // A Retry that is not allowed yet (under a minute since the last try) comes back unchanged. When every
      // try is used up the card already says so, so only a row that can still be retried needs a word here.
      if (row?.status === 'failed' && canRetry(row)) say('Give it a minute, then try again.');
    } catch (e) {
      replace({ id, status: 'failed' });
      say(chatErrorMessage(e));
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
      {!items.length ? (
        <GlassCard className="co-empty">
          <p>
            {kind === 'weekly'
              ? 'No weekly debriefs yet. Your first one appears on the Saturday after a week you traded.'
              : `Your first debrief appears at ${arrivalTime} the day after your next trading day.`}
          </p>
        </GlassCard>
      ) : null}
      {items.map((d) => <DebriefCard key={d.id} debrief={d} onAsk={onAsk} onRetry={retry} retryError={retryErrors[d.id]} />)}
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
