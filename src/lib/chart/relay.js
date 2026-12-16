/**
 * Browser client for the FinhubKH chart relay (AllTick fan-out).
 * Protocol: subscribe/unsubscribe → tick { symbol, price, ts }.
 */

const DEFAULT_WS = 'wss://relay.finhubkh.com/ws';

export function chartRelayWsUrl() {
  const raw = String(import.meta.env?.VITE_CHART_RELAY_URL || DEFAULT_WS).trim();
  return raw || DEFAULT_WS;
}

/** Derive HTTP origin for /v1/candles from the WS URL. */
export function chartRelayHttpBase() {
  const ws = chartRelayWsUrl();
  try {
    const u = new URL(ws);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '';
    u.search = '';
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return 'https://relay.finhubkh.com';
  }
}

/**
 * Manage one shared WebSocket with ref-counted symbol subscriptions.
 */
export function createChartRelayClient({ url = chartRelayWsUrl(), onTick, onStatus } = {}) {
  let ws = null;
  let reconnectTimer = null;
  let closed = false;
  /** @type {Map<string, Set<(tick: { symbol: string, price: number, ts: number }) => void>>} */
  const listeners = new Map();
  let status = 'idle';

  const setStatus = (s) => {
    status = s;
    try {
      onStatus?.(s);
    } catch {
      /* ignore */
    }
  };

  const send = (obj) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  };

  const resubscribeAll = () => {
    for (const symbol of listeners.keys()) {
      send({ type: 'subscribe', symbol });
    }
  };

  const connect = () => {
    if (closed) return;
    setStatus('connecting');
    try {
      ws = new WebSocket(url);
    } catch {
      setStatus('offline');
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      setStatus('live');
      resubscribeAll();
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg?.type !== 'tick') return;
      const symbol = String(msg.symbol || '').toUpperCase();
      const price = Number(msg.price);
      const bid = Number(msg.bid);
      const ask = Number(msg.ask);
      const ts = Number(msg.ts) || Date.now();
      if (!symbol || !Number.isFinite(price)) return;
      const tick = {
        symbol,
        price,
        ts,
        ...(Number.isFinite(bid) && bid > 0 ? { bid } : {}),
        ...(Number.isFinite(ask) && ask > 0 ? { ask } : {}),
      };
      try {
        onTick?.(tick);
      } catch {
        /* ignore */
      }
      const set = listeners.get(symbol);
      if (!set) return;
      for (const fn of set) {
        try {
          fn(tick);
        } catch {
          /* ignore */
        }
      }
    };

    ws.onclose = () => {
      ws = null;
      if (!closed) {
        setStatus('offline');
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
  };

  const scheduleReconnect = () => {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 2500);
  };

  /**
   * @param {string} symbol
   * @param {(tick: { symbol: string, price: number, ts: number }) => void} handler
   * @returns {() => void} unsubscribe
   */
  const subscribe = (symbol, handler) => {
    const id = String(symbol || '').toUpperCase();
    if (!id || typeof handler !== 'function') return () => {};
    let set = listeners.get(id);
    if (!set) {
      set = new Set();
      listeners.set(id, set);
      send({ type: 'subscribe', symbol: id });
    }
    set.add(handler);
    if (!ws && !closed) connect();
    return () => {
      const cur = listeners.get(id);
      if (!cur) return;
      cur.delete(handler);
      if (cur.size === 0) {
        listeners.delete(id);
        send({ type: 'unsubscribe', symbol: id });
      }
    };
  };

  const getStatus = () => status;

  const close = () => {
    closed = true;
    clearTimeout(reconnectTimer);
    listeners.clear();
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    ws = null;
    setStatus('idle');
  };

  return { subscribe, getStatus, close, connect };
}

/** Module-level singleton so multiple chart mounts share one socket. */
let shared = null;

export function getSharedChartRelay() {
  if (!shared) {
    shared = createChartRelayClient();
  }
  return shared;
}
