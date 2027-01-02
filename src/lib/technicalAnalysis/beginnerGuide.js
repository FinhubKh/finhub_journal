/** Beginner spotlight tours for Technical → ATR and Technical → Sessions. */

export const GUIDE_STORAGE_KEYS = Object.freeze({
  atr: 'finhub:v2:ta-tour-atr-seen',
  sessions: 'finhub:v2:ta-tour-sessions-seen',
});

export const ATR_GUIDE_STEPS = Object.freeze([
  {
    n: 1,
    title: 'Start by picking a pair',
    body: 'This box chooses the market you are looking at. Start with gold (XAUUSD) if you are new. When you change it, every number on this page updates.',
    target: '[data-guide="pair"]',
  },
  {
    n: 2,
    title: 'This label tells you if today is calm or wild',
    body: 'Quiet means the market is calmer than usual. Normal is a typical day. Elevated or Extreme means price is moving more than usual.',
    target: '[data-guide="status"]',
  },
  {
    n: 3,
    title: 'These numbers are the usual move',
    body: 'Each card shows how far this pair usually travels. Daily is one day. Weekly, monthly, and yearly are longer windows. Traders call the daily number ATR. The bar shows how much of that usual move has already happened.',
    target: '[data-guide="moves"]',
  },
  {
    n: 4,
    title: 'This bar shows how much of today is used up',
    body: 'Price often travels about one usual daily move. This bar tells you how much of that room is already gone, and how far price could still stretch up or down.',
    target: '[data-guide="exhaust"]',
  },
  {
    n: 5,
    title: 'The calendar colors each day',
    body: 'Each square is one day. A stronger color means a bigger move. Tap a day to see more detail. Use this to spot quiet days and wild days.',
    target: '[data-guide="calendar"]',
  },
  {
    n: 6,
    title: 'Some weekdays usually move more',
    body: 'This card compares Monday to Friday. A longer bar means that weekday usually has a bigger move. Use it to see which days are often busier.',
    target: '[data-guide="weekday"]',
  },
  {
    n: 7,
    title: 'This helps with stop and size',
    body: 'Use the usual daily move as a yardstick for a stop and a trade size. It is a helper, not a buy or sell signal.',
    target: '[data-guide="sizing"]',
  },
]);

export const SESSIONS_GUIDE_STEPS = Object.freeze([
  {
    n: 1,
    title: 'Start by picking a pair',
    body: 'This box chooses the market. The rest of the page then shows that pair’s usual busy hours and quiet hours.',
    target: '[data-guide="pair"]',
  },
  {
    n: 2,
    title: 'This tells you which session is open now',
    body: 'Asia, London, and New York take turns. This label shows which one is live right now, in your clock or UTC.',
    target: '[data-guide="live"]',
  },
  {
    n: 3,
    title: 'These cards split the day',
    body: 'Each card is one trading session. The big number is how far price usually moves in that session. A fuller bar means that session takes a bigger share of the day.',
    target: '[data-guide="sessions"]',
  },
  {
    n: 4,
    title: 'Each bar is one hour',
    body: 'Taller bars are busier hours. The line across the chart is the average hour. Hover a bar to read that hour.',
    target: '[data-guide="hours"]',
  },
  {
    n: 5,
    title: 'Who makes the high or the low',
    body: 'This card tells you how often each session makes the day’s high or the day’s low. A higher percent means that session often sets the extreme.',
    target: '[data-guide="extremes"]',
  },
  {
    n: 6,
    title: 'Use it as a clock',
    body: 'Sessions tell you when the market is usually busy. They do not tell you to buy or sell.',
    target: '[data-guide="live"]',
  },
]);

const STEPS_BY_PAGE = Object.freeze({
  atr: ATR_GUIDE_STEPS,
  sessions: SESSIONS_GUIDE_STEPS,
});

export function guideSteps(pageId) {
  return STEPS_BY_PAGE[pageId] || ATR_GUIDE_STEPS;
}

function storageKey(pageId) {
  return GUIDE_STORAGE_KEYS[pageId] || GUIDE_STORAGE_KEYS.atr;
}

export function isGuideSeen(pageId, storage) {
  try {
    return storage?.getItem(storageKey(pageId)) === '1';
  } catch {
    return false;
  }
}

export function markGuideSeen(pageId, storage) {
  try {
    storage?.setItem(storageKey(pageId), '1');
  } catch {
    /* storage unavailable */
  }
}

export function shouldAutoOpenGuide(pageId, storage) {
  return !isGuideSeen(pageId, storage);
}

function isTypingTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** Next / back / skip, or null when the key should be ignored. */
export function guideKeyAction(key, target) {
  if (isTypingTarget(target)) return null;
  // Let Enter press the focused button (Back, Skip) natively.
  if (key === 'Enter' && ['BUTTON', 'A'].includes(String(target?.tagName || '').toUpperCase())) return null;
  if (key === 'ArrowRight' || key === 'Enter') return 'next';
  if (key === 'ArrowLeft') return 'back';
  if (key === 'Escape') return 'skip';
  return null;
}

export function createGuideState({ seen = false, total = 6 } = {}) {
  return {
    open: !seen,
    seen: Boolean(seen),
    index: 0,
    direction: 1,
    animKey: 0,
    total,
  };
}

export function reduceGuide(state, action) {
  const type = action?.type;
  if (type === 'reopen') {
    return { ...state, open: true, index: 0, direction: 1, animKey: state.animKey + 1 };
  }
  if (type === 'skip') {
    return { ...state, open: false, seen: true };
  }
  if (!state.open) return state;
  if (type === 'back') {
    if (state.index <= 0) return state;
    return { ...state, index: state.index - 1, direction: -1, animKey: state.animKey + 1 };
  }
  if (type === 'next') {
    if (state.index >= state.total - 1) {
      return { ...state, open: false, seen: true };
    }
    return { ...state, index: state.index + 1, direction: 1, animKey: state.animKey + 1 };
  }
  return state;
}

/** Place the explanation card next to the highlighted target, kept inside the viewport. */
export function placeTourCard(target, card, viewport, gap = 14) {
  const vw = viewport.width;
  const vh = viewport.height;
  const width = Math.min(card.width, vw - 24);
  const height = card.height;
  let placement = 'bottom';
  let top = target.bottom + gap;
  if (top + height > vh - 12) {
    placement = 'top';
    top = target.top - gap - height;
  }
  if (top < 12) {
    placement = 'bottom';
    top = Math.max(12, Math.min(target.bottom + gap, vh - height - 12));
  }
  let left = target.left + (target.width / 2) - (width / 2);
  left = Math.min(Math.max(12, left), vw - width - 12);
  return { top, left, width, placement };
}
