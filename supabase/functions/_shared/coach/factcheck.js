/**
 * Checks that the trades a reply describes exist in the data the model was given. A debrief once called a
 * 00:55 BTCUSD buy "the 21:40 XAUUSD short", copied from an example in its rules. Deliberately narrow: a false
 * alarm costs a correction call (or fails the debrief), so only clear trade descriptions are checked:
 *   - "HH:MM SYMBOL buy|sell|long|short": a trade of that symbol and direction opened or closed at that local time.
 *     Without a direction word the time is left alone: "after 21:00 XAUUSD was choppy", windows ("14:00-16:00
 *     XAUUSD") and cut-offs are advice, not trade descriptions;
 *   - any word shaped like a currency or metal pair (XAUUSD, BTCUSDT, EURUSDm): a symbol in the data;
 *   - the prompt's refs (T1, T2, …): only in trade_refs, never in the text.
 * `symbols` are the other symbols the model was shown (stats, previous focus, notes); they count as known, but
 * only the trade rows have times to check. Returns problems in words the model can act on; empty when fine.
 */

const CODE = 'XAU|XAG|BTC|ETH|USD|EUR|GBP|JPY|AUD|NZD|CAD|CHF|SGD|HKD|NOK|SEK|ZAR|MXN|TRY|CNH|PLN';
// Two codes back to back, plus an optional lower-case broker suffix: XAUUSD, BTCUSDT, EURUSDm.
const PAIR = new RegExp(`^(?:${CODE})(?:${CODE}|USDT)[a-z]{0,2}$`);
const SYMBOL_WORD = /\b[A-Z][A-Z0-9]{4,9}[a-z]{0,2}\b/g;
// A time that is not part of a longer clock (21:40:15) or the end of a range (14:00-16:00); a symbol starting
// upper-case (NAS100 and US30 count) with an optional ".r" style suffix; then a direction word that is not the
// start of "short-term", "buy-in" or "sell-off".
const TIME_SYMBOL =
  /(?<![\d:])(?<!\d{1,2}:\d{2}\s*[-–—]\s*)(\d{1,2}):(\d{2})(?![\d:])\s+([A-Z][A-Za-z0-9]{1,9})(?:\.[a-z]+)?\s+([Bb]uy|[Ss]ell|[Ll]ong|[Ss]hort)(?![\w'’-])/g;
const REF = /\bT\d{1,3}\b/g;
const DIRECTION = { buy: 'buy', long: 'buy', sell: 'sell', short: 'sell' };

/** Upper-case letters and digits only: 'XAUUSDc' → 'XAUUSDC'. */
const normalize = (symbol) => String(symbol || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const looksLikeSymbol = (word) => PAIR.test(word);

/** Same instrument: equal, or one is the other plus a broker suffix (XAUUSD ↔ XAUUSDc, BTCUSD ↔ BTCUSDT). */
function sameSymbol(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 6 && (x.startsWith(y) || y.startsWith(x)));
}

const clock = (value) => (typeof value === 'string' ? value.slice(-5) : null);

/** Every pair-shaped word in a text: the symbols the model was shown outside the trade rows. */
export function symbolWords(text) {
  if (typeof text !== 'string') return [];
  return [...new Set([...text.matchAll(SYMBOL_WORD)].map(([word]) => word).filter(looksLikeSymbol))];
}

const SLANG_RE = /\b(bro|bruh|dude)\b/i;
const RISK_NOUN_RE = /\b(?:biggest|largest|worst|max(?:imum)?)\s+loss\b/i;
const RISK_FAIL_CLAIM_RE = /\b(?:more\s+than\s+(?:double|twice|2x)|over\s+2x|exceed(?:ed|ing|s)?\s+(?:2x|twice|double|the\s+30-day|your\s+30-day)|pull(?:ed|s|ing)?\s+(?:the\s+)?grade\s+down)\b/i;
const STREAK_NOUN_RE = /\b(?:losing\s+streak|losses\s+in\s+a\s+row|loss\s+streak)\b/i;
const STREAK_FAIL_CLAIM_RE = /\b(?:pull(?:ed|s|ing)?\s+(?:the\s+)?grade\s+down|exceed(?:ed|ing|s)?\s+(?:the\s+)?limit)\b/i;
const EXP_NOUN_RE = /\bexpectancy\b/i;
const EXP_FAIL_CLAIM_RE = /\b(?:negative|not\s+positive|below\s+(?:the\s+|your\s+)?30-day)\b/i;

function splitSentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
}

/** Check that prose never flips a passed grade criterion into a failure or uses banned casual slang. */
export function checkConsistency(texts, grade = null) {
  const errors = new Set();
  const criteria = Array.isArray(grade?.criteria) ? grade.criteria : [];
  const risk = criteria.find((c) => c.id === 'risk');
  const streak = criteria.find((c) => c.id === 'streak');
  const exp = criteria.find((c) => c.id === 'expectancy');

  for (const text of texts) {
    if (typeof text !== 'string' || !text) continue;

    if (SLANG_RE.test(text)) {
      errors.add('remove casual slang (bro/bruh/dude) and keep a calm, professional tone');
    }
    if (text.includes('!')) {
      errors.add('remove exclamation marks and keep a calm, objective tone');
    }

    for (const sentence of splitSentences(text)) {
      if (risk?.passed && RISK_NOUN_RE.test(sentence) && RISK_FAIL_CLAIM_RE.test(sentence)) {
        errors.add('contradiction: the risk criterion PASSED (+1, biggest loss was within 2x the 30-day average loss) — do not claim the biggest loss exceeded 2x or pulled the grade down');
      }
      if (streak?.passed && STREAK_NOUN_RE.test(sentence) && STREAK_FAIL_CLAIM_RE.test(sentence)) {
        errors.add('contradiction: the losing-streak discipline criterion PASSED (+1) — do not claim the losing streak pulled the grade down');
      }
      if (exp?.points === 2 && EXP_NOUN_RE.test(sentence) && EXP_FAIL_CLAIM_RE.test(sentence)) {
        errors.add('contradiction: expectancy earned full points (+2, positive and at/above the 30-day baseline) — do not describe expectancy as negative or below the 30-day average');
      }
    }
  }
  return [...errors];
}

export function factCheck(texts, rows, { symbols = [], refs = [], grade = null } = {}) {
  const trades = Array.isArray(rows) ? rows : [];
  const known = (symbol) => trades.some((t) => sameSymbol(t.symbol, symbol)) || symbols.some((s) => sameSymbol(s, symbol));
  const refSet = new Set(refs);
  const errors = new Set();
  const unknown = new Set(); // symbols already reported, so the symbol-word pass doesn't repeat them

  for (const text of texts) {
    if (typeof text !== 'string' || !text) continue;

    for (const [match, hour, minute, symbol, directionWord] of text.matchAll(TIME_SYMBOL)) {
      const time = `${hour.padStart(2, '0')}:${minute}`;
      const sameMarket = trades.filter((t) => sameSymbol(t.symbol, symbol));
      if (!sameMarket.length) {
        if (!looksLikeSymbol(symbol) || known(symbol)) continue; // not a pair, or only in the stats: nothing to check
        errors.add(`"${match}" names ${symbol}, which is not a symbol in the data you were given`);
        unknown.add(normalize(symbol));
        continue;
      }
      const wanted = DIRECTION[directionWord.toLowerCase()];
      const atTime = sameMarket.filter((t) => clock(t.open) === time || clock(t.close) === time);
      if (!atTime.length) {
        errors.add(`"${match}": no ${symbol} trade in data.trades opened or closed at ${time}; describe each trade by the open time, symbol and direction in its own row`);
      } else if (!atTime.some((t) => DIRECTION[String(t.direction || '').toLowerCase()] === wanted)) {
        const actual = String(atTime[0].direction || 'unknown').toLowerCase();
        errors.add(`"${match}": the ${symbol} trade at ${time} was a ${actual}, not a ${directionWord.toLowerCase()}`);
      }
    }

    for (const [word] of text.matchAll(SYMBOL_WORD)) {
      if (looksLikeSymbol(word) && !unknown.has(normalize(word)) && !known(word)) {
        errors.add(`${word} is not a symbol in the data you were given`);
        unknown.add(normalize(word));
      }
    }

    for (const [ref] of text.matchAll(REF)) {
      if (refSet.has(ref)) {
        errors.add(`the text mentions ${ref}: refs belong only in trade_refs; describe the trade by its open time, symbol and direction`);
      }
    }
  }
  for (const err of checkConsistency(texts, grade)) errors.add(err);
  return [...errors];
}
