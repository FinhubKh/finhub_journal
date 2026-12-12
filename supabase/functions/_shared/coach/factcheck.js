/**
 * Checks that the trades a reply describes exist in the data the model was given. A debrief once called a
 * 00:55 BTCUSD buy "the 21:40 XAUUSD short", copied from an example in its rules. Deliberately narrow: a false
 * alarm costs a correction call (or fails the debrief), so only clear trade descriptions are checked:
 *   - "HH:MM SYMBOL [buy|sell|long|short]": a trade of that symbol opened or closed at that local time
 *     (and has that direction, when one is named);
 *   - any word shaped like a symbol (XAUUSD, BTCUSDT, EURUSDm): a symbol in the data;
 *   - refs (T1, T2, …): only in trade_refs, never in the text.
 * Times that describe no trade ("no trades after 21:00") are left alone. `extraSymbols` are symbols the model saw
 * only in the stats (the trade list is capped): they count as known, but their trades can't be checked.
 * Returns a list of problems in words the model can act on; empty when the text is fine.
 */

// Codes a trading symbol is built from; a capitalised word with none of them is not taken for a symbol.
const SYMBOL_PARTS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'XAU', 'XAG', 'BTC', 'ETH', 'USDT'];
const SYMBOL_WORD = /\b[A-Z][A-Z0-9]{4,9}[a-z]{0,2}\b/g;
const TIME_SYMBOL = /\b(\d{1,2}):(\d{2})\s+([A-Z][A-Z0-9]{4,9}[a-z]{0,2})\b(?:\s+([Bb]uy|[Ss]ell|[Ll]ong|[Ss]hort)\b)?/g;
const REF = /\bT\d{1,3}\b/g;
const DIRECTION = { buy: 'buy', long: 'buy', sell: 'sell', short: 'sell' };

/** Upper-case letters and digits only: 'XAUUSDc' → 'XAUUSDC'. */
const normalize = (symbol) => String(symbol || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

function looksLikeSymbol(word) {
  const core = word.replace(/[a-z]+$/, '');
  return core.length >= 6 && SYMBOL_PARTS.some((part) => core.includes(part));
}

/** Same instrument: equal, or one is the other plus a broker suffix (XAUUSD ↔ XAUUSDc, BTCUSD ↔ BTCUSDT). */
function sameSymbol(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 6 && (x.startsWith(y) || y.startsWith(x)));
}

const clock = (value) => (typeof value === 'string' ? value.slice(-5) : null);

export function factCheck(texts, rows, extraSymbols = []) {
  const trades = Array.isArray(rows) ? rows : [];
  const known = (symbol) => trades.some((t) => sameSymbol(t.symbol, symbol)) || extraSymbols.some((s) => sameSymbol(s, symbol));
  const errors = new Set();
  const unknown = new Set(); // symbols already reported, so the symbol-word pass doesn't repeat them

  for (const text of texts) {
    if (typeof text !== 'string' || !text) continue;

    for (const [match, hour, minute, symbol, directionWord] of text.matchAll(TIME_SYMBOL)) {
      if (!looksLikeSymbol(symbol)) continue;
      const time = `${hour.padStart(2, '0')}:${minute}`;
      const sameMarket = trades.filter((t) => sameSymbol(t.symbol, symbol));
      if (!sameMarket.length) {
        if (known(symbol)) continue; // only in the stats: nothing to check the time against
        errors.add(`"${match}" names ${symbol}, which is not a symbol in data.trades`);
        unknown.add(normalize(symbol));
        continue;
      }
      const atTime = sameMarket.filter((t) => clock(t.open) === time || clock(t.close) === time);
      if (!atTime.length) {
        errors.add(`"${match}": no ${symbol} trade in data.trades opened or closed at ${time}; use the open time from the trade's own row`);
        continue;
      }
      const wanted = directionWord ? DIRECTION[directionWord.toLowerCase()] : null;
      if (wanted && !atTime.some((t) => DIRECTION[String(t.direction || '').toLowerCase()] === wanted)) {
        const actual = String(atTime[0].direction || 'unknown').toLowerCase();
        errors.add(`"${match}": the ${symbol} trade at ${time} was a ${actual}, not a ${directionWord.toLowerCase()}`);
      }
    }

    for (const [word] of text.matchAll(SYMBOL_WORD)) {
      if (looksLikeSymbol(word) && !unknown.has(normalize(word)) && !known(word)) {
        errors.add(`${word} is not a symbol in data.trades`);
        unknown.add(normalize(word));
      }
    }

    for (const [ref] of text.matchAll(REF)) {
      errors.add(`the text mentions ${ref}: refs belong only in trade_refs; describe the trade by its open time, symbol and direction`);
    }
  }
  return [...errors];
}
