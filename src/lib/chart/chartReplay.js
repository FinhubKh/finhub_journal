/** Pure helpers for TradingView-style bar replay on the live Charts page. */
import { generateCandleTicks, liveTickTimingForSpeed } from '../backtestReplay/replayTicks';

export const CHART_REPLAY_SPEEDS = Object.freeze([
  { id: '0.5', label: '0.5×', ms: 2000 },
  { id: '1', label: '1×', ms: 1000 },
  { id: '2', label: '2×', ms: 500 },
  { id: '5', label: '5×', ms: 200 },
  { id: '10', label: '10×', ms: 100 },
]);

export function replaySpeedMs(speedId) {
  return CHART_REPLAY_SPEEDS.find((s) => s.id === speedId)?.ms ?? 1000;
}

/** Matches klinecharts DEFAULT_OFFSET_RIGHT_DISTANCE so live charts keep their right gap. */
export const LIVE_OFFSET_RIGHT_PX = 80;

/** Right-side gap that parks the replay head near the middle of the pane. */
export function replayCenterOffsetPx(paneWidth) {
  const width = Number(paneWidth);
  if (!Number.isFinite(width) || width <= LIVE_OFFSET_RIGHT_PX) return LIVE_OFFSET_RIGHT_PX;
  return Math.round(width / 2);
}

/** Keep auto-follow only while the user has not panned away and the head is still on screen. */
export function shouldFollowReplayHead({ follow, lastIndex, visibleFrom, visibleTo } = {}) {
  if (!follow) return false;
  const last = Number(lastIndex);
  const from = Number(visibleFrom);
  const to = Number(visibleTo);
  if (![last, from, to].every(Number.isFinite)) return false;
  return last >= from && last <= to;
}

export function clampReplayIndex(bars, index) {
  if (!Array.isArray(bars) || bars.length === 0) return -1;
  const i = Number(index);
  if (!Number.isFinite(i)) return 0;
  return Math.max(0, Math.min(bars.length - 1, Math.round(i)));
}

export function sliceReplayBars(bars, cursor) {
  const i = clampReplayIndex(bars, cursor);
  if (i < 0) return [];
  return bars.slice(0, i + 1);
}

/** Last bar whose timestamp is <= target. -1 when every bar is newer. */
export function indexAtOrBefore(bars, timestamp) {
  const ts = Number(timestamp);
  if (!Array.isArray(bars) || !bars.length || !Number.isFinite(ts)) return -1;
  if (ts < bars[0].timestamp) return -1;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (bars[mid].timestamp <= ts) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function nextReplayCursor(bars, cursor, steps = 1) {
  if (!Array.isArray(bars) || bars.length === 0) return -1;
  const from = clampReplayIndex(bars, cursor);
  const n = Math.max(0, Math.round(Number(steps) || 0));
  return Math.min(bars.length - 1, from + n);
}

/** Merge candle pages oldest-first. Later rows win on the same timestamp. */
export function mergeReplayBars(left, right) {
  const map = new Map();
  for (const row of [...(left || []), ...(right || [])]) {
    const ts = Number(row?.timestamp);
    if (!Number.isFinite(ts)) continue;
    map.set(ts, row);
  }
  return [...map.values()].sort((a, b) => a.timestamp - b.timestamp);
}

/** Prepend older history and keep the cursor on the same timestamp. */
export function prependReplayHistory(bars, older, cursor) {
  const current = Array.isArray(bars) ? bars : [];
  const at = current[clampReplayIndex(current, cursor)]?.timestamp;
  const merged = mergeReplayBars(older, current);
  const nextCursor = at == null ? clampReplayIndex(merged, cursor) : indexAtOrBefore(merged, at);
  return { bars: merged, cursor: nextCursor < 0 ? 0 : nextCursor };
}

export function formatReplayClock(timestamp) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return '—';
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateTimeLocalValue(timestamp) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Frames that build `bar` from its open to its close. The last frame is the exact historical bar. */
export function buildReplayFrames(bar, { speedId, digits, subBars, tfMs }) {
  const { ticksPerBar } = liveTickTimingForSpeed(speedId);
  const frames = generateCandleTicks(bar, { ticksPerBar, digits, subBars, tfMs });
  return frames.map((f) => (f.isFinalTick ? bar : { ...bar, ...f.bar }));
}
