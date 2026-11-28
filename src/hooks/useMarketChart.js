import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SYMBOL, isMarketSymbol, marketSymbol } from '../lib/checklistView';
import { loadTradingViewScript } from '../lib/tradingView';

const STORAGE_KEY = 'finhub_checklist_chart_symbol';

function readSavedSymbol() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isMarketSymbol(saved)) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_SYMBOL;
}

/**
 * TradingView widget for the checklist market panel (classic and v2).
 * Put `hostRef` on an empty element; the widget is rebuilt when the symbol changes.
 */
export function useMarketChart() {
  const hostRef = useRef(null);
  const containerIdRef = useRef(`tv_chart_${Math.random().toString(36).slice(2, 10)}`);
  const [symbolId, setSymbolId] = useState(readSavedSymbol);
  const [error, setError] = useState(null);
  const symbol = marketSymbol(symbolId);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, symbolId);
    } catch {
      /* ignore */
    }
  }, [symbolId]);

  useEffect(() => {
    let cancelled = false;
    const containerId = containerIdRef.current;
    const host = hostRef.current;

    async function mount() {
      setError(null);
      try {
        await loadTradingViewScript();
      } catch {
        if (!cancelled) setError('Could not load market chart.');
        return;
      }
      if (cancelled || !hostRef.current || !window.TradingView) return;

      hostRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.id = containerId;
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      hostRef.current.appendChild(mountNode);

      const isDark = document.documentElement.classList.contains('dark');
      // TradingView mutates the container; it is recreated on symbol change.
      new window.TradingView.widget({
        autosize: true,
        symbol: symbol.tv,
        interval: '15',
        timezone: 'Etc/UTC',
        theme: isDark ? 'dark' : 'light',
        style: '1',
        locale: 'en',
        toolbar_bg: isDark ? '#18181b' : '#ffffff',
        enable_publishing: false,
        allow_symbol_change: false,
        hide_top_toolbar: false,
        hide_side_toolbar: false,
        hide_legend: false,
        save_image: false,
        container_id: containerId,
      });
    }

    mount();

    return () => {
      cancelled = true;
      if (host) host.innerHTML = '';
    };
  }, [symbol.tv]);

  return { hostRef, symbolId, setSymbolId, error };
}
