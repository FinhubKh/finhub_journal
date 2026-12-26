import { useEffect, useRef } from 'react';

const SCRIPT_ID = 'cf-turnstile-api';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const FLEXIBLE_MIN_WIDTH = 300;

let scriptPromise = null;

/**
 * Cloudflare Turnstile's flexible widget has a 300px minimum width; switch to compact
 * on narrower containers so the widget never clips horizontally.
 */
export function pickTurnstileSize(widthPx) {
  return Number.isFinite(widthPx) && widthPx > 0 && widthPx < FLEXIBLE_MIN_WIDTH
    ? 'compact'
    : 'flexible';
}

function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  const existing = document.getElementById(SCRIPT_ID);
  if (existing) {
    scriptPromise = new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => {
        existing.remove();
        scriptPromise = null;
        reject(new Error('Turnstile failed to load'));
      }, { once: true });
    });
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      reject(new Error('Turnstile failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Managed Turnstile widget. Calls onToken(token|null) when solved / expired / error.
 */
export default function TurnstileWidget({ action, onToken, className = '' }) {
  const hostRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!sitekey || !hostRef.current) return undefined;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !hostRef.current || !window.turnstile) return;
        if (widgetIdRef.current != null) {
          try { window.turnstile.remove(widgetIdRef.current); } catch { /* ignore */ }
          widgetIdRef.current = null;
        }
        const width = hostRef.current.getBoundingClientRect?.().width ?? 0;
        widgetIdRef.current = window.turnstile.render(hostRef.current, {
          sitekey,
          action,
          // Always show the checkbox — managed mode otherwise auto-passes invisibly.
          appearance: 'always',
          size: pickTurnstileSize(width),
          callback: (token) => onTokenRef.current?.(token || null),
          'expired-callback': () => onTokenRef.current?.(null),
          'error-callback': () => onTokenRef.current?.(null),
          theme: 'auto',
        });
      })
      .catch(() => onTokenRef.current?.(null));

    return () => {
      cancelled = true;
      if (widgetIdRef.current != null && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current); } catch { /* ignore */ }
        widgetIdRef.current = null;
      }
    };
  }, [action, sitekey]);

  if (!sitekey) {
    return (
      <p className={className} style={{ fontSize: '0.85rem', opacity: 0.75 }}>
        Bot check is not configured.
      </p>
    );
  }

  return <div ref={hostRef} className={className} />;
}
