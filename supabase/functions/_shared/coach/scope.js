/**
 * Fast, zero-cost off-topic scope guardrail for AI Advisor chat.
 * Blocks obvious non-trading trivia/coding/lifestyle prompts BEFORE calling the LLM,
 * while strictly avoiding false positives on trading, risk, psychology, macro/central-bank,
 * journal, or short conversational follow-ups.
 */

const TRADING_CONTEXT_RE = new RegExp(
  [
    // Core trading & journal domain
    '\\b(?:trade|trades|trading|trader|journal|account|broker|mt4|mt5|prop|funded|ftmo|challenge)\\b',
    '\\b(?:pnl|p&l|profit|loss|losses|losing|win|wins|winning|winrate|wr|expectancy|drawdown|dd|equity|balance|margin|leverage|spread|commission|swap)\\b',
    '\\b(?:lot|lots|sizing|position|positions|entry|entries|exit|exits|stop|sl|tp|target|targets|breakeven|be|pip|pips|tick|ticks|point|points|rr|r-multiple|kelly|sharpe|sortino|pf)\\b',
    '\\b(?:setup|setups|strategy|strategies|playbook|edge|backtest|replay|scalp|swing|intraday|order|orders|limit|market|buy|sell|long|short|bull|bear|trend|range|breakout|pullback|smc|ict|fvg|liquidity|atr|ema|rsi|vwap|candle|chart)\\b',
    '\\b(?:session|sessions|london|asian|asia|ny|new york|frankfurt|sydney|killzone|debrief|pre-session|what-if|simulate)\\b',
    '\\b(?:leak|leaks|revenge|overtrading|overtrade|tilt|fomo|discipline|psychology|emotion|emotions|fear|greed|streak|streaks|hold time|mistake|mistakes|risk|execution|consistency)\\b',
    // Macro & markets
    '\\b(?:forex|fx|crypto|gold|silver|oil|indices|index|nasdaq|sp500|dow|dxy|yield|bond|bonds|rates?|inflation|cpi|ppi|gdp|nfp|payroll|pmi|fomc|fed|ecb|boj|boe|rba|boc|snb|powell|lagarde|ueda|bailey|central bank|blackout|news|calendar|macro|economic|economy)\\b',
    // Common ticker / currency shapes
    '\\b(?:xau|xag|btc|eth|sol|usd|eur|gbp|jpy|aud|nzd|cad|chf|us30|us100|us500|nas100|spx|ndx|ger40|uk100|wti|usoil|xauusd|eurusd|gbpusd|usdjpy|btcusd|btcusdt)\\b',
    // Khmer trading keywords
    '(?:ជួញដូរ|ប្រតិបត្តិការ|ចំណេញ|ខាត|ហានិភ័យ|មាស|ទីផ្សារ|ព័ត៌មាន|វិន័យ|គណនី|យុទ្ធសាស្ត្រ|វគ្គ|ថ្ងៃនេះ|ម្សិលមិញ|សប្[តដ]ាហ៍)',
  ].join('|'),
  'i',
);

const OBVIOUS_OFFTOPIC_RE = new RegExp(
  [
    // General trivia / celebrity / biography / geography
    '^\\s*(?:who\\s+(?:is|was|are|were)\\b|when\\s+was\\b.+\\bborn\\b|how\\s+(?:old|tall)\\s+is\\b|what\\s+is\\s+the\\s+(?:capital|population|height|weather|meaning\\s+of\\s+life)\\b)',
    '\\b(?:elon\\s+musk|taylor\\s+swift|cristiano\\s+ronaldo|lionel\\s+messi|lebron\\s+james|donald\\s+trump|barack\\s+obama|joe\\s+biden|bill\\s+gates|jeff\\s+bezos|mark\\s+zuckerberg|mrbeast|kpop|blackpink|bts)\\b',
    // Entertainment, food, travel, lifestyle
    '\\b(?:recipe\\s+for|how\\s+to\\s+cook|cook\\s+me|ingredients\\s+for|best\\s+restaurant|hotel\\s+in|flight\\s+to|tourist\\s+attractions?|weather\\s+(?:in|today|tomorrow)|tell\\s+me\\s+a\\s+joke|write\\s+(?:me\\s+)?a\\s+(?:poem|song|story|essay|rap|letter|email\\s+to\\s+my)|lyrics\\s+to|movie\\s+recommendation|anime|netflix|minecraft|valorant|fortnite|football\\s+match|soccer\\s+score|world\\s+cup|nba\\s+score|horoscope|zodiac)\\b',
    // General software coding / homework unrelated to trading
    '\\b(?:write\\s+(?:me\\s+)?(?:a\\s+)?(?:python|javascript|typescript|java|c\\+\\+|html|css|sql|react|php|rust|golang)\\s+(?:code|script|function|program|app)|solve\\s+(?:this|my)\\s+(?:math|algebra|calculus|physics|chemistry|homework)|do\\s+my\\s+homework|fix\\s+my\\s+(?:react|css|html|python|javascript)\\s+bug)\\b',
  ].join('|'),
  'i',
);

const KHMER_SCRIPT_RE = /[\u1780-\u17FF]/;

/** True when a message is clearly outside trading/journal scope and safe to refuse immediately without calling the LLM. */
export function isClearlyOffTopic(text, symbols = []) {
  const s = String(text || '').trim();
  if (!s) return false;

  // Never block if the message mentions any known account symbol or trading/macro keyword.
  if (TRADING_CONTEXT_RE.test(s)) return false;
  const upper = s.toUpperCase();
  for (const sym of symbols || []) {
    const clean = String(sym || '').trim().toUpperCase();
    if (clean.length >= 3 && upper.includes(clean)) return false;
  }

  return OBVIOUS_OFFTOPIC_RE.test(s);
}

/** Concise refusal message matching English or Khmer without answering the off-topic question. */
export function offTopicRefusal(message, preferredLanguage = 'en') {
  const useKhmer = KHMER_SCRIPT_RE.test(String(message || '')) || preferredLanguage === 'km';
  if (useKhmer) {
    return 'ខ្ញុំអាចជួយបានតែលើការវិភាគការជួញដូរ ការគ្រប់គ្រងហានិភ័យ វិន័យ និងទិន្នន័យគណនី FinHubKH Journal របស់អ្នកប៉ុណ្ណោះ។ សូមសួរអំពីប្រតិបត្តិការ ការខាតបង់ ឬយុទ្ធសាស្ត្រជួញដូររបស់អ្នក។';
  }
  return 'I can only help with your FinHubKH trading journal, trade performance, risk management, and execution discipline. Ask me about your trades, behavioral leaks, setups, or session performance.';
}
