const TV_SCRIPT = 'https://s3.tradingview.com/tv.js';

/** Loads tv.js once. A failed load is forgotten, so a later call can retry. */
export function loadTradingViewScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.TradingView) return Promise.resolve();
  if (window.__tvScriptPromise) return window.__tvScriptPromise;

  window.__tvScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${TV_SCRIPT}"]`);
    if (existing) {
      if (window.TradingView) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('TradingView script failed')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TV_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('TradingView script failed'));
    document.head.appendChild(script);
  });

  window.__tvScriptPromise.catch(() => {
    window.__tvScriptPromise = null;
  });
  return window.__tvScriptPromise;
}
