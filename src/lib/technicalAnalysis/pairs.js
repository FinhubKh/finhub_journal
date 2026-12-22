/**
 * Pair catalog, normalization, metadata inference, and unit formatting for the
 * Technical Analysis — Daily ATR Calendar.
 */

export const DEFAULT_ATR_PAIR = 'XAUUSD';
export const DEFAULT_ATR_PERIOD = 14;
export const ATR_PERIODS = Object.freeze([5, 7, 14, 20, 21]);

export const TA_PAIR_GROUPS = Object.freeze([
  'Metals & Energy',
  'Forex Majors',
  'Forex Crosses',
  'Forex Exotics',
  'Indices',
  'Crypto',
]);

/** Curated popular pairs. Any other Forex cross, Crypto pair, or Yahoo ticker can also be entered freely. */
export const TA_PAIRS = Object.freeze([
  // Metals & Energy
  { id: 'XAUUSD', label: 'XAU/USD', name: 'Gold / US Dollar', group: 'Metals & Energy', decimals: 2, pipSize: 0.1, unitPrefix: '$', defaultUnit: 'price', supportsPips: true },
  { id: 'XAGUSD', label: 'XAG/USD', name: 'Silver / US Dollar', group: 'Metals & Energy', decimals: 3, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: true },
  { id: 'USOIL', label: 'USOIL', name: 'WTI Crude Oil', group: 'Metals & Energy', decimals: 2, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: false },
  { id: 'UKOIL', label: 'UKOIL', name: 'Brent Crude Oil', group: 'Metals & Energy', decimals: 2, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: false },
  { id: 'NGAS', label: 'NGAS', name: 'Natural Gas', group: 'Metals & Energy', decimals: 3, pipSize: 0.001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false },
  { id: 'XPTUSD', label: 'XPT/USD', name: 'Platinum / US Dollar', group: 'Metals & Energy', decimals: 2, pipSize: 0.1, unitPrefix: '$', defaultUnit: 'price', supportsPips: false },
  { id: 'COPPER', label: 'COPPER', name: 'Copper Futures', group: 'Metals & Energy', decimals: 4, pipSize: 0.001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false },

  // Forex Majors
  { id: 'EURUSD', label: 'EUR/USD', name: 'Euro / US Dollar', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPUSD', label: 'GBP/USD', name: 'British Pound / US Dollar', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDJPY', label: 'USD/JPY', name: 'US Dollar / Japanese Yen', group: 'Forex Majors', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDCHF', label: 'USD/CHF', name: 'US Dollar / Swiss Franc', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'AUDUSD', label: 'AUD/USD', name: 'Australian Dollar / US Dollar', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'NZDUSD', label: 'NZD/USD', name: 'New Zealand Dollar / US Dollar', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDCAD', label: 'USD/CAD', name: 'US Dollar / Canadian Dollar', group: 'Forex Majors', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },

  // Forex Crosses
  { id: 'EURGBP', label: 'EUR/GBP', name: 'Euro / British Pound', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'EURJPY', label: 'EUR/JPY', name: 'Euro / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'EURCHF', label: 'EUR/CHF', name: 'Euro / Swiss Franc', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'EURAUD', label: 'EUR/AUD', name: 'Euro / Australian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'EURCAD', label: 'EUR/CAD', name: 'Euro / Canadian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'EURNZD', label: 'EUR/NZD', name: 'Euro / New Zealand Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPJPY', label: 'GBP/JPY', name: 'British Pound / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPCHF', label: 'GBP/CHF', name: 'British Pound / Swiss Franc', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPAUD', label: 'GBP/AUD', name: 'British Pound / Australian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPCAD', label: 'GBP/CAD', name: 'British Pound / Canadian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'GBPNZD', label: 'GBP/NZD', name: 'British Pound / New Zealand Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'AUDJPY', label: 'AUD/JPY', name: 'Australian Dollar / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'AUDCHF', label: 'AUD/CHF', name: 'Australian Dollar / Swiss Franc', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'AUDCAD', label: 'AUD/CAD', name: 'Australian Dollar / Canadian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'AUDNZD', label: 'AUD/NZD', name: 'Australian Dollar / New Zealand Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'NZDJPY', label: 'NZD/JPY', name: 'New Zealand Dollar / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'NZDCHF', label: 'NZD/CHF', name: 'New Zealand Dollar / Swiss Franc', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'NZDCAD', label: 'NZD/CAD', name: 'New Zealand Dollar / Canadian Dollar', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'CADJPY', label: 'CAD/JPY', name: 'Canadian Dollar / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'CADCHF', label: 'CAD/CHF', name: 'Canadian Dollar / Swiss Franc', group: 'Forex Crosses', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'CHFJPY', label: 'CHF/JPY', name: 'Swiss Franc / Japanese Yen', group: 'Forex Crosses', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },

  // Forex Exotics
  { id: 'USDSGD', label: 'USD/SGD', name: 'US Dollar / Singapore Dollar', group: 'Forex Exotics', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDHKD', label: 'USD/HKD', name: 'US Dollar / Hong Kong Dollar', group: 'Forex Exotics', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDCNH', label: 'USD/CNH', name: 'US Dollar / Offshore Yuan', group: 'Forex Exotics', decimals: 5, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDTHB', label: 'USD/THB', name: 'US Dollar / Thai Baht', group: 'Forex Exotics', decimals: 3, pipSize: 0.01, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDMXN', label: 'USD/MXN', name: 'US Dollar / Mexican Peso', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDZAR', label: 'USD/ZAR', name: 'US Dollar / South African Rand', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDTRY', label: 'USD/TRY', name: 'US Dollar / Turkish Lira', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDSEK', label: 'USD/SEK', name: 'US Dollar / Swedish Krona', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDNOK', label: 'USD/NOK', name: 'US Dollar / Norwegian Krone', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },
  { id: 'USDPLN', label: 'USD/PLN', name: 'US Dollar / Polish Zloty', group: 'Forex Exotics', decimals: 4, pipSize: 0.0001, defaultUnit: 'pips', supportsPips: true },

  // Indices
  { id: 'NAS100', label: 'NAS100', name: 'Nasdaq 100', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'SPX500', label: 'SPX500', name: 'S&P 500', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'US30', label: 'US30', name: 'Dow Jones 30', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'US2000', label: 'US2000', name: 'Russell 2000', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'DE40', label: 'DE40', name: 'Germany DAX 40', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'UK100', label: 'UK100', name: 'UK FTSE 100', group: 'Indices', decimals: 1, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'JP225', label: 'JP225', name: 'Japan Nikkei 225', group: 'Indices', decimals: 0, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'HK50', label: 'HK50', name: 'Hong Kong Hang Seng', group: 'Indices', decimals: 0, pipSize: 1, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },
  { id: 'DXY', label: 'DXY', name: 'US Dollar Index', group: 'Indices', decimals: 3, pipSize: 0.01, unitSuffix: 'pts', defaultUnit: 'price', supportsPips: false },

  // Crypto (24/7 markets)
  { id: 'BTCUSD', label: 'BTC/USD', name: 'Bitcoin / US Dollar', group: 'Crypto', decimals: 2, pipSize: 1, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true, chartSymbolId: 'BTCUSDT' },
  { id: 'ETHUSD', label: 'ETH/USD', name: 'Ethereum / US Dollar', group: 'Crypto', decimals: 2, pipSize: 1, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true, chartSymbolId: 'ETHUSDT' },
  { id: 'SOLUSD', label: 'SOL/USD', name: 'Solana / US Dollar', group: 'Crypto', decimals: 2, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'XRPUSD', label: 'XRP/USD', name: 'XRP / US Dollar', group: 'Crypto', decimals: 4, pipSize: 0.0001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'BNBUSD', label: 'BNB/USD', name: 'BNB / US Dollar', group: 'Crypto', decimals: 2, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'ADAUSD', label: 'ADA/USD', name: 'Cardano / US Dollar', group: 'Crypto', decimals: 4, pipSize: 0.0001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'DOGEUSD', label: 'DOGE/USD', name: 'Dogecoin / US Dollar', group: 'Crypto', decimals: 5, pipSize: 0.0001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'AVAXUSD', label: 'AVAX/USD', name: 'Avalanche / US Dollar', group: 'Crypto', decimals: 2, pipSize: 0.01, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'LINKUSD', label: 'LINK/USD', name: 'Chainlink / US Dollar', group: 'Crypto', decimals: 3, pipSize: 0.001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
  { id: 'SUIUSD', label: 'SUI/USD', name: 'Sui / US Dollar', group: 'Crypto', decimals: 4, pipSize: 0.0001, unitPrefix: '$', defaultUnit: 'price', supportsPips: false, tradesWeekends: true },
]);

const PAIRS_BY_ID = new Map(TA_PAIRS.map((p) => [p.id, p]));

const ISO_FX = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'NZD', 'CAD',
  'SGD', 'HKD', 'CNH', 'CNY', 'SEK', 'NOK', 'DKK', 'PLN',
  'CZK', 'HUF', 'TRY', 'ZAR', 'MXN', 'BRL', 'INR', 'KRW',
  'THB', 'MYR', 'IDR', 'PHP', 'TWD', 'VND', 'KHR', 'SAR',
  'AED', 'ILS', 'RUB', 'CLP', 'COP', 'PEN', 'ARS', 'RON',
  'BGN', 'ISK', 'QAR', 'KWD', 'NGN', 'EGP', 'PKR',
]);

/** Clean user input into a canonical pair id (e.g. "eur/jpy" -> "EURJPY", "btc-usd" -> "BTC-USD" or "BTCUSD"). */
export function normalizePairInput(raw) {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '';
  const compact = clean.replace(/[\s/_-]+/g, '');
  if (PAIRS_BY_ID.has(compact)) return compact;
  // Map BTCUSDT -> BTCUSD if matching a curated crypto pair.
  if (compact.endsWith('USDT') && PAIRS_BY_ID.has(`${compact.slice(0, -4)}USD`)) {
    return `${compact.slice(0, -4)}USD`;
  }
  if (compact.length === 6) {
    const base = compact.slice(0, 3);
    const quote = compact.slice(3, 6);
    if (base !== quote && ISO_FX.has(base) && ISO_FX.has(quote)) return compact;
  }
  return clean.replace(/\s+/g, '');
}

export function findPresetPair(symbolId) {
  const key = normalizePairInput(symbolId);
  return PAIRS_BY_ID.get(key) || null;
}

/**
 * Filter preset pairs by query text and optional category group.
 * Matches symbol id, formatted label ("EUR/JPY"), full name ("Japanese Yen"), and group.
 */
export function filterPresetPairs(query = '', group = 'All') {
  const q = String(query || '').trim().toUpperCase();
  const qCompact = q.replace(/[\s/_-]+/g, '');
  return TA_PAIRS.filter((p) => {
    if (group && group !== 'All' && p.group !== group) return false;
    if (!q) return true;
    const hay = `${p.id} ${p.label} ${p.name} ${p.group}`.toUpperCase();
    return hay.includes(q) || p.id.includes(qCompact);
  });
}

function medianPrice(bars) {
  if (!Array.isArray(bars) || bars.length === 0) return null;
  const closes = bars
    .slice(-60)
    .map((b) => Number(b?.close))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (closes.length === 0) return null;
  return closes[Math.floor(closes.length / 2)];
}

/**
 * Infer formatting & pip metadata for any pair (preset or custom user-entered ticker).
 * Uses preset definition when available; otherwise inspects ticker syntax and recent price magnitude.
 */
export function inferPairMeta(symbolId, { bars = [], shortName = null, yahoo = null } = {}) {
  const preset = findPresetPair(symbolId);
  if (preset) return preset;

  const id = normalizePairInput(symbolId) || DEFAULT_ATR_PAIR;
  const compact = id.replace(/[\s/_-]+/g, '');
  const y = String(yahoo || '').toUpperCase();
  const med = medianPrice(bars);

  // Detect 6-letter forex pair
  const isSixFx = compact.length === 6 && ISO_FX.has(compact.slice(0, 3)) && ISO_FX.has(compact.slice(3, 6));
  if (isSixFx || y.endsWith('=X')) {
    const base = compact.slice(0, 3);
    const quote = compact.slice(3, 6);
    const isJpyLike = quote === 'JPY' || (med != null && med >= 20 && med < 500);
    const isHighExotic = med != null && med >= 500;
    return {
      id,
      label: isSixFx ? `${base}/${quote}` : id,
      name: shortName || (isSixFx ? `${base} / ${quote}` : id),
      group: 'Forex',
      decimals: isHighExotic ? 2 : isJpyLike ? 3 : 5,
      pipSize: isHighExotic ? 1 : isJpyLike ? 0.01 : 0.0001,
      defaultUnit: isHighExotic ? 'price' : 'pips',
      supportsPips: !isHighExotic,
      tradesWeekends: false,
    };
  }

  // Detect crypto pair (BTC-USD, SOLUSDT, PEPE/USD...)
  const isCrypto = y.includes('-USD') || y.includes('-EUR') || y.includes('-BTC')
    || /(USDT|USDC)$/.test(compact) || /\/USD$/.test(id);
  const decimals = med == null
    ? 2
    : med >= 1000 ? 2
      : med >= 10 ? 2
        : med >= 1 ? 4
          : 5;

  return {
    id,
    label: id,
    name: shortName || id,
    group: isCrypto ? 'Crypto' : 'Custom',
    decimals,
    pipSize: 10 ** (-Math.min(4, decimals)),
    unitPrefix: y.endsWith('-USD') || isCrypto ? '$' : '',
    defaultUnit: 'price',
    supportsPips: false,
    tradesWeekends: isCrypto,
  };
}

/** Available display units for a pair ('pips' | 'price' | 'pct'). */
export function availableUnitsForPair(meta) {
  if (meta?.supportsPips) {
    return [
      { id: 'pips', label: 'Pips' },
      { id: 'price', label: 'Price' },
      { id: 'pct', label: '%' },
    ];
  }
  return [
    { id: 'price', label: meta?.unitSuffix === 'pts' ? 'Points' : 'Price' },
    { id: 'pct', label: '%' },
  ];
}

export function defaultUnitForPair(meta) {
  return meta?.defaultUnit || 'price';
}

export function formatPrice(value, meta) {
  if (!Number.isFinite(value)) return '—';
  const decimals = meta?.decimals ?? 2;
  const abs = Math.abs(value);
  // Keep ATR price deltas legible without trailing noise on large numbers.
  const frac = abs >= 1000 ? Math.min(decimals, 1)
    : abs >= 100 ? Math.min(decimals, 2)
      : decimals;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: frac,
    maximumFractionDigits: frac,
  }).format(value);
  return `${meta?.unitPrefix || ''}${formatted}`;
}

export function formatPips(priceDelta, meta, { compact = false } = {}) {
  if (!Number.isFinite(priceDelta) || !meta?.pipSize) return '—';
  const pips = priceDelta / meta.pipSize;
  const abs = Math.abs(pips);
  const frac = abs >= 100 ? 0 : 1;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: frac,
    maximumFractionDigits: frac,
  }).format(pips);
  return compact ? `${formatted}p` : `${formatted} pips`;
}

export function formatPct(pctValue, { signed = false } = {}) {
  if (!Number.isFinite(pctValue)) return '—';
  const abs = Math.abs(pctValue);
  const frac = abs >= 10 ? 1 : 2;
  const sign = signed && pctValue > 0 ? '+' : '';
  return `${sign}${pctValue.toFixed(frac)}%`;
}

/**
 * Format an ATR or daily range delta in the user's selected unit ('pips' | 'price' | 'pct').
 * `pctValue` is required when `unit === 'pct'`.
 */
export function formatAtrValue(priceDelta, { unit = 'price', meta, pctValue = null, compact = false } = {}) {
  if (unit === 'pct') return formatPct(pctValue);
  if (unit === 'pips' && meta?.supportsPips) return formatPips(priceDelta, meta, { compact });
  if (!Number.isFinite(priceDelta)) return '—';
  const abs = Math.abs(priceDelta);
  const baseDecimals = meta?.decimals ?? 2;
  const frac = abs >= 1000 ? 0
    : abs >= 100 ? (meta?.unitPrefix === '$' && !compact ? Math.min(baseDecimals, 2) : Math.min(baseDecimals, 1))
      : abs >= 1 ? Math.min(baseDecimals, 2)
        : Math.min(baseDecimals, 5);
  const numStr = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: frac,
    maximumFractionDigits: frac,
  }).format(priceDelta);
  if (meta?.unitPrefix) return `${meta.unitPrefix}${numStr}`;
  if (meta?.unitSuffix && !compact) return `${numStr} ${meta.unitSuffix}`;
  return numStr;
}
