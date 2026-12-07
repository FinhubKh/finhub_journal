/** Browser helpers for exporting a share card. Every function takes `env` so tests can pass a fake. */

export function canCopyImage(env = globalThis) {
  return Boolean(env.ClipboardItem && env.navigator?.clipboard?.write);
}

export function canShareFile(file, env = globalThis) {
  if (!file || !env.navigator?.canShare) return false;
  try {
    return Boolean(env.navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

/**
 * Whether this browser can share PNG files at all, asked once with a stand-in file so the Share
 * button doesn't have to wait for the card to exist before it can be shown.
 */
export function canShareImages(env = globalThis) {
  try {
    return canShareFile(new env.File([''], 'x.png', { type: 'image/png' }), env);
  } catch {
    return false;
  }
}

export function cardFileName(kind, stamp) {
  return stamp ? `finhubkh-${kind}-${stamp}.png` : `finhubkh-${kind}.png`;
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png');
  });
}

export function downloadBlob(blob, filename, doc = globalThis.document) {
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyBlob(blob, env = globalThis) {
  await env.navigator.clipboard.write([new env.ClipboardItem({ 'image/png': blob })]);
}

/** 'shared' or 'cancelled'; throws on real failures. */
export async function shareFile(file, env = globalThis) {
  try {
    await env.navigator.share({ files: [file] });
    return 'shared';
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancelled';
    throw err;
  }
}
