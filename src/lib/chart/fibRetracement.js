/** TradingView-style Fib retracement levels, including the two extension targets. */
export const FIB_RETRACEMENT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];

export const FIB_LEVEL_COLORS = {
  0: '#787b86',
  0.236: '#f23645',
  0.382: '#ff9800',
  0.5: '#4caf50',
  0.618: '#089981',
  0.786: '#2962ff',
  1: '#787b86',
  1.272: '#9c27b0',
  1.618: '#9c27b0',
};

/** Level 0 sits on the second point; level 1 sits on the first point. */
export function fibLevelPrice(firstValue, secondValue, level) {
  return secondValue + (firstValue - secondValue) * level;
}

export function fibLevelY(firstY, secondY, level) {
  return secondY + (firstY - secondY) * level;
}

export function fibRetracementLevels(firstValue, secondValue) {
  return FIB_RETRACEMENT_LEVELS.map((level) => ({
    level,
    price: fibLevelPrice(firstValue, secondValue, level),
    color: FIB_LEVEL_COLORS[level],
  }));
}

/** Horizontal span of the Fib levels, between the two handles. */
export function fibSpanX(firstX, secondX) {
  return { left: Math.min(firstX, secondX), right: Math.max(firstX, secondX) };
}

export function withDrawingNote(extendData, note) {
  const text = String(note ?? '');
  if (extendData && typeof extendData === 'object') return { ...extendData, note: text };
  return text;
}
