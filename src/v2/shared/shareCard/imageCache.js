/**
 * Remembers loaded images by source, so toggling Show $ or the name doesn't fetch and decode the
 * logo, QR and photo again. Caches the promise, so two calls at once share one load; a failed load
 * is forgotten and the next call tries again.
 */
export function createImageCache(load) {
  const loads = new Map();
  return function get(src) {
    if (!loads.has(src)) {
      const pending = load(src);
      loads.set(src, pending);
      pending.catch(() => {
        if (loads.get(src) === pending) loads.delete(src);
      });
    }
    return loads.get(src);
  };
}
