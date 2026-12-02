/** Pure helpers for the custom drawing tools (no KLineChart import, so tests can load them). */

export function fmtPrice(v, decimals = 2) {
  return Number.isFinite(v) ? v.toFixed(decimals) : '';
}

/** Price change text, e.g. "+12.50 (+0.47%)". */
export function changeText(from, to, decimals = 2) {
  const d = to - from;
  const pct = from ? (d / from) * 100 : 0;
  const sign = d >= 0 ? '+' : '';
  return `${sign}${fmtPrice(d, decimals)} (${sign}${pct.toFixed(2)}%)`;
}

/** Bars between two timestamps for the chart's current period, as text. */
export function spanText(t0, t1) {
  const ms = Math.abs(t1 - t0);
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h}h ${mins % 60}m`;
  return `${Math.round(h / 24)}d`;
}

/** Arrowhead lines at `to`, pointing along from -> to. */
export function arrowHead(from, to, size = 12) {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const spread = Math.PI / 7;
  return [
    { x: to.x - size * Math.cos(a - spread), y: to.y - size * Math.sin(a - spread) },
    to,
    { x: to.x - size * Math.cos(a + spread), y: to.y - size * Math.sin(a + spread) },
  ];
}

/** Take-profit price at 2R on the opposite side of the stop. */
export function takeProfitPrice(entry, stop, r = 2) {
  return entry + r * (entry - stop);
}

export function riskReward(entry, stop, target) {
  const risk = Math.abs(entry - stop);
  return risk ? Math.abs(target - entry) / risk : 0;
}

