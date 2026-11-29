/**
 * Release values ("0.3%", "-132.5B", "248K", "<0.1%") parsed and compared with the consensus
 * forecast. Pure. Shared by the economic-calendar-predict Edge Function (sanitizePrediction) and
 * the frontend (src/lib/economicCalendar.js), so both read "above / in line / below" the same way.
 */

const MULTIPLIERS = Object.freeze({ '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12, '%': 1 });

// Optional "<" / ">" bound, optional sign, digits (thousands commas allowed), optional decimals,
// optional unit: % or a K / M / B / T magnitude.
const VALUE = /^([<>])?\s*([+-])?\s*(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d+))?\s*(%|[KMBT])?$/i;

/**
 * { value, bound: '<' | '>' | null, kind: 'percent' | 'number', suffix, decimals } for one
 * release value, or null when the text is not a single number. K/M/B/T are scaled into `value`.
 */
export function parseReleaseValue(text) {
  if (typeof text !== 'string') return null;
  const match = text.trim().replace(/−/g, '-').match(VALUE);
  if (!match) return null;
  const [, bound = null, sign = '', whole, fraction = '', rawSuffix = ''] = match;
  if (!whole && !fraction) return null;
  const suffix = rawSuffix.toUpperCase();
  const magnitude = Number(`${whole.replace(/,/g, '') || '0'}.${fraction || '0'}`);
  return {
    value: (sign === '-' ? -1 : 1) * magnitude * MULTIPLIERS[suffix],
    bound,
    kind: suffix === '%' ? 'percent' : 'number',
    suffix,
    decimals: fraction.length,
  };
}

// Equal up to float noise from scaling (0.248M vs 248K). Infinite ends are equal only to themselves.
const same = (a, b) => a === b
  || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)));

/** A value as the range it stands for: "<0.1" is (-∞, 0.1), ">50" is (50, ∞), "0.3" is [0.3, 0.3]. */
function range({ value, bound }) {
  if (bound === '<') return { lo: -Infinity, hi: value, loOpen: true, hiOpen: true };
  if (bound === '>') return { lo: value, hi: Infinity, loOpen: true, hiOpen: true };
  return { lo: value, hi: value, loOpen: false, hiOpen: false };
}

/** True when every value in `a` is greater than every value in `b`. */
function entirelyAbove(a, b) {
  if (same(a.lo, b.hi)) return a.loOpen || b.hiOpen;
  return a.lo > b.hi;
}

/**
 * 'above' | 'in_line' | 'below': where `prediction` sits against the consensus `forecast`.
 * Identical text is in line. Otherwise both must parse as numbers of the same kind (a percent
 * only compares with a percent; K/M/B/T and plain numbers compare by value). null when they don't,
 * or when a "<" / ">" bound leaves the order open ("0.0%" against "<0.1%").
 */
export function compareReleaseValues(prediction, forecast) {
  if (typeof prediction !== 'string' || typeof forecast !== 'string') return null;
  const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  if (norm(prediction) === '' || norm(forecast) === '') return null;
  if (norm(prediction) === norm(forecast)) return 'in_line';

  const p = parseReleaseValue(prediction);
  const f = parseReleaseValue(forecast);
  if (!p || !f || p.kind !== f.kind) return null;
  if (p.bound === f.bound && same(p.value, f.value)) return 'in_line';
  const pr = range(p);
  const fr = range(f);
  if (entirelyAbove(pr, fr)) return 'above';
  if (entirelyAbove(fr, pr)) return 'below';
  return null;
}
