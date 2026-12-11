import { useCallback, useEffect, useRef, useState } from 'react';
import { generateDebrief, listDebriefs } from '../../../api/coach';
import { chatErrorMessage, debriefView } from '../../../lib/coachView';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import DebriefCard from './DebriefCard';

const PAGE = 10;

export default function DebriefFeed({ accountId, kind, onAsk }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const loadingMore = useRef(false);
  const sentinel = useRef(null);
  const inflight = useRef(new Set());

  useEffect(() => {
    let alive = true;
    setLoading(true);
    listDebriefs({ accountId, kind, limit: PAGE })
      .then((rows) => {
        if (!alive) return;
        setItems(rows);
        setHasMore(rows.length === PAGE);
      })
      .catch((e) => alive && setError(chatErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [accountId, kind]);

  const loadOlder = useCallback(async () => {
    if (loadingMore.current || !items.length) return;
    loadingMore.current = true;
    try {
      const rows = await listDebriefs({ accountId, kind, before: items[items.length - 1].period_start, limit: PAGE });
      setItems((prev) => [...prev, ...rows]);
      setHasMore(rows.length === PAGE);
    } catch (e) {
      setError(chatErrorMessage(e));
    } finally {
      loadingMore.current = false;
    }
  }, [accountId, kind, items]);

  useEffect(() => {
    const el = sentinel.current;
    if (!hasMore || !el) return undefined;
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loadOlder(); });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadOlder]);

  const replace = useCallback((row) => {
    if (row) setItems((prev) => prev.map((d) => (d.id === row.id ? { ...d, ...row } : d)));
  }, []);

  // One /generate call per debrief at a time. The automatic call below and a Retry click can hit the
  // same row, and the slower answer (an unchanged "running" row) must not overwrite the finished one.
  const write = useCallback(async (id) => {
    if (inflight.current.has(id)) return null;
    inflight.current.add(id);
    try {
      return await generateDebrief(id);
    } finally {
      inflight.current.delete(id);
    }
  }, []);

  // Don't make the trader wait for the cron: write the newest debrief now if it is still queued.
  // (No "alive" guard: React's dev double-run would drop the one answer. The feed is remounted per
  // account and kind, and `replace` ignores ids it no longer holds.)
  const pendingTopId = items[0] && debriefView(items[0]) === 'working' ? items[0].id : null;
  useEffect(() => {
    if (!pendingTopId) return;
    write(pendingTopId).then(replace).catch(() => {});
  }, [pendingTopId, write, replace]);

  const retry = useCallback(async (debrief) => {
    setError('');
    replace({ id: debrief.id, status: 'running' });
    try {
      const row = await write(debrief.id);
      if (!row) return;
      replace(row);
      // A retry that is not allowed yet (under a minute since the last try, or tries used up) comes back unchanged.
      if (row.status === 'failed') setError('Coach could not write this one yet. Try again in a minute.');
    } catch (e) {
      replace({ id: debrief.id, status: 'failed' });
      setError(chatErrorMessage(e));
    }
  }, [replace, write]);

  if (loading) return <Skeleton height={280} />;
  return (
    <div className="co-feed__list">
      {error ? <p className="co-error" role="alert">{error}</p> : null}
      {!items.length && !error ? (
        <GlassCard className="co-empty">
          <p>
            {kind === 'weekly'
              ? 'No weekly debriefs yet. Your first one appears on the Saturday after a week you traded.'
              : 'No closed trades yet. Your first debrief appears the morning after you trade.'}
          </p>
        </GlassCard>
      ) : null}
      {items.map((d) => <DebriefCard key={d.id} debrief={d} onAsk={onAsk} onRetry={retry} />)}
      {hasMore ? <div ref={sentinel} className="co-sentinel" aria-hidden="true" /> : null}
    </div>
  );
}
