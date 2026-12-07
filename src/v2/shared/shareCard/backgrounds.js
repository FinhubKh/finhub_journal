/** Share card backgrounds: 6 gradient presets or the user's own photo, remembered in this browser only. */

export const PRESET_STOPS = [0, 0.45, 1];

export const PRESETS = [
  { id: 'violet', label: 'Violet', stops: ['#2e1065', '#4c1d95', '#0f172a'] },
  { id: 'midnight', label: 'Midnight', stops: ['#0f172a', '#1e293b', '#020617'] },
  { id: 'emerald', label: 'Emerald', stops: ['#022c22', '#065f46', '#0f172a'] },
  { id: 'sunset', label: 'Sunset', stops: ['#431407', '#9a3412', '#1e1b4b'] },
  { id: 'ocean', label: 'Ocean', stops: ['#082f49', '#0369a1', '#0f172a'] },
  { id: 'rose', label: 'Rose', stops: ['#4c0519', '#9f1239', '#18181b'] },
];

export const DEFAULT_BACKGROUND = Object.freeze({ type: 'preset', preset: 'violet' });

const KEY = 'finhubkh.shareCard.background';

export function loadBackground(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(KEY) || 'null');
    if (v?.type === 'photo' && typeof v.dataUrl === 'string' && v.dataUrl.startsWith('data:image/')) {
      return { type: 'photo', dataUrl: v.dataUrl };
    }
    if (v?.type === 'preset' && PRESETS.some((p) => p.id === v.preset)) {
      return { type: 'preset', preset: v.preset };
    }
  } catch {
    // broken JSON or blocked storage: use the default
  }
  return { ...DEFAULT_BACKGROUND };
}

/**
 * Returns false when the browser refuses to store it (e.g. storage full). The previous choice is
 * dropped then, so an older photo is not restored on the next visit in place of what the user picked.
 */
export function saveBackground(background, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(background));
    return true;
  } catch {
    try {
      storage.removeItem(KEY);
    } catch {
      // storage is blocked altogether: nothing more to clean up
    }
    return false;
  }
}

/** Photos above this are refused before decoding: a huge image can exhaust the tab's memory. */
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

/**
 * Decode a picked image and cover-crop it to 1080×1350 JPEG (quality 0.85).
 * Rejects on files over MAX_PHOTO_BYTES and on files the browser can't decode.
 */
export async function photoToDataUrl(file, { width = 1080, height = 1350 } = {}) {
  if (file.size > MAX_PHOTO_BYTES) throw new Error('This photo is too large');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    canvas.getContext('2d').drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close?.();
  }
}
