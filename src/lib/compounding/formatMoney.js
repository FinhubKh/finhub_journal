export function formatMoney(value, options) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (options?.compact) {
    if (abs >= 1000) {
      const short = `${(abs / 1000).toFixed(1)}k`;
      return value < 0 ? `-$${short}` : `$${short}`;
    }
    const short = abs.toLocaleString('en-US', { maximumFractionDigits: 0 });
    return value < 0 ? `-$${short}` : `$${short}`;
  }
  const formatted = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return value < 0 ? `-$${formatted}` : `$${formatted}`;
}

/** Chart axis and tooltip amount: up to two decimals, so small accounts get readable ticks. */
export function formatMoneyTick(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return n < 0 ? `-$${formatted}` : `$${formatted}`;
}
