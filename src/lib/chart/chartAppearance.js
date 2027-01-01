export const CHART_BG_PRESETS = [
  { id: 'theme', label: 'Theme', color: null },
  { id: 'black', label: 'Black', color: '#000000' },
  { id: 'navy', label: 'Navy', color: '#131722' },
  { id: 'white', label: 'White', color: '#ffffff' },
];

export const DEFAULT_APPEARANCE = {
  background: null,
  showGrid: true,
  candleUp: null,
  candleDown: null,
};

const HEX = /^#([0-9a-f]{6})$/i;

export function appearanceStorageKey(userId) {
  return `finhub_chart_appearance:${userId || 'anon'}`;
}

export function normalizeHexColor(value) {
  const text = String(value || '').trim();
  return HEX.test(text) ? text.toLowerCase() : null;
}

export function normalizeAppearance(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE };
  return {
    background: normalizeHexColor(raw.background),
    showGrid: raw.showGrid !== false,
    candleUp: normalizeHexColor(raw.candleUp),
    candleDown: normalizeHexColor(raw.candleDown),
  };
}

/** Colour inputs need a 6-digit hex. Theme tokens may be short or 8-digit. */
export function toColorInputValue(color, fallback = '#7ee0a1') {
  const text = String(color || '').trim();
  const six = normalizeHexColor(text);
  if (six) return six;
  const short = /^#([0-9a-f]{3})$/i.exec(text);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const eight = /^#([0-9a-f]{8})$/i.exec(text);
  if (eight) return `#${eight[1].slice(0, 6)}`.toLowerCase();
  return normalizeHexColor(fallback) || '#7ee0a1';
}

export function readChartAppearance(storage, userId) {
  try {
    const text = storage?.getItem(appearanceStorageKey(userId));
    if (!text) return { ...DEFAULT_APPEARANCE };
    return normalizeAppearance(JSON.parse(text));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function writeChartAppearance(storage, userId, appearance) {
  try {
    storage?.setItem(appearanceStorageKey(userId), JSON.stringify(normalizeAppearance(appearance)));
    return true;
  } catch {
    return false;
  }
}

export function isDarkHex(color) {
  const hex = normalizeHexColor(color);
  if (!hex) return true;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

/** Axis/grid colours that stay readable on a custom chart background. */
export function chartContrast(background, isDark) {
  const darkBg = background ? isDarkHex(background) : Boolean(isDark);
  return {
    darkBg,
    grid: darkBg ? 'rgba(255,255,255,0.06)' : 'rgba(18,22,36,0.07)',
    muted: darkBg ? '#9aa0b0' : '#5a5f6e',
    text: darkBg ? '#f2f3f7' : '#13141a',
    line: darkBg ? 'rgba(255,255,255,0.12)' : 'rgba(18,22,36,0.12)',
    surface: darkBg ? '#1c1d25' : '#fdfdfe',
  };
}
