/** Plain wording for errors from the trading server, so internal details never reach the screen. */

export const TERMINAL_UNAVAILABLE = 'Trading is temporarily unavailable. Try again shortly.';
export const TERMINAL_EXPIRED = 'Trading session expired. Please unlock again.';
const GENERIC = 'Something went wrong. Please try again.';
const UNCONFIRMED = "We couldn't confirm this request. Check your positions and orders before trying again.";
const CONNECT_FAILED = "Couldn't connect to MT5. Check your login, server and master password, then try again.";

const LOGIN_MESSAGES = [
  /^Please accept the live execution risk disclaimer/i,
  /^No saved login found/i,
  /^(Terminal )?trading account not found/i,
  /^Live Trading Terminal currently supports/i,
  /^A valid numeric MT5 login ID/i,
  /^MT5 broker server name is required/i,
  /^(MT5 )?broker rejected login \d+ on .+master password/i,
  /^Could not connect to .+ with login \d+\. Check your/i,
  /^Timed out connecting to .+\. Check your/i,
  /^Trading is not permitted for this login/i,
];

const TRADE_MESSAGES = [
  /^No live quote available/i,
  /^Market quote unavailable/i,
  /^Lost connection to MT5 account/i,
  /^Trading session is not connected/i,
  /^Symbol info missing for/i,
  /^Timed out connecting to MT5 broker terminal/i,
  /^Symbol '.+' not found on broker server /i,
];

const INTERNAL = new RegExp([
  '\\b(vps|slots?|pool|worker|daemon|bridge|ipc|robocopy|traceback|errno|winerror|http|snapshot|json|supabase|redis|postgres|exception|template|auto-provision|cloning)\\b',
  '\\b[a-z]+_[a-z_]+\\b',
  '[a-z]error\\b',
  'error:',
  '[a-z]:\\\\',
  '\\.exe\\b|\\.py\\b',
  '\\d+\\.\\d+\\.\\d+\\.\\d+',
  'object has no attribute|nonetype|invalid literal|could not convert|unknown operation|invalid unlock request|does not belong',
  'connection attempts|timed out|timeout|refused|unreachable|internal server|bad gateway|service unavailable',
  'violates|constraint|relation "|column "|permission denied|schema cache|jwt|duplicate key',
  '[<>{}]',
].join('|'), 'i');

const clean = (raw) => String(raw ?? '').trim().replace(/^["'](.*)["']$/s, '$1').trim();

function known(text) {
  if (/session (expired|worker disconnected)/i.test(text)) return TERMINAL_EXPIRED;
  if (/autotrading|algo\/api trading/i.test(text)) return 'Trading is unavailable for this connection. Please contact support.';
  if (/\bslots?\b|\bvps\b|pool unreachable/i.test(text)) return TERMINAL_UNAVAILABLE;
  if (/^unauthorized$/i.test(text)) return 'Please sign in again.';
  if (/^MT5 broker server not found/i.test(text)) return 'MT5 broker server not found. Check the server name.';
  const rejected = /^MT5 broker rejected login (\d+): (.+)$/is.exec(text);
  if (rejected) {
    const reason = /^[([]([a-z0-9 ,.'-]{1,60})[)\]]$/i.exec(rejected[2])?.[1];
    return `MT5 broker rejected login ${rejected[1]}${reason ? ` (${reason})` : ''}. Check your login, server and master password.`;
  }
  if (/^MT5 login failed/i.test(text)) return CONNECT_FAILED;
  const code = /^(?:MT5 rejected order|(Modify|Close|Cancel) rejected) \(retcode (-?\d+)\)$/i.exec(text);
  if (code) return `${code[1] ? `${code[1]} request` : 'Order'} rejected by broker (code ${code[2]}).`;
  return '';
}

const isLoginMessage = (text) => LOGIN_MESSAGES.some((re) => re.test(text));
const looksInternal = (text) => text.length > 200 || INTERNAL.test(text);

/**
 * kind: 'login' (only known login messages pass), 'order' (a server failure may hide a filled order),
 * or 'trade' (broker reasons pass unless they look internal).
 */
export function terminalErrorMessage(raw, { status = 0, kind = 'trade' } = {}) {
  const text = clean(raw);
  const mapped = text ? known(text) : '';
  if (mapped) return mapped;
  if (text && isLoginMessage(text)) return text;
  if (kind === 'login') return status >= 500 ? TERMINAL_UNAVAILABLE : CONNECT_FAILED;
  if (text && TRADE_MESSAGES.some((re) => re.test(text))) return text;
  if (status >= 500) return kind === 'order' ? UNCONFIRMED : TERMINAL_UNAVAILABLE;
  if (!text || looksInternal(text)) return kind === 'order' && !text ? UNCONFIRMED : GENERIC;
  return text;
}

export function terminalErrorKind(path) {
  if (path.startsWith('/session/unlock')) return 'login';
  if (/^\/(orders|positions|copy\/orders)/.test(path)) return 'order';
  return 'trade';
}

const withError = (row, kind) => (row && typeof row === 'object' && row.error
  ? { ...row, error: terminalErrorMessage(row.error, { status: Number(row.http_status) || 0, kind }) }
  : row);

const withLastError = (row) => (row?.last_error
  ? { ...row, last_error: terminalErrorMessage(row.last_error, { kind: row.connected ? 'trade' : 'login' }) }
  : row);

/** Rewrites error text carried inside successful trading responses. */
export function cleanTerminalResponse(data, path = '') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const kind = terminalErrorKind(path);
  const out = { ...withError(data, kind) };
  if (out.quote) out.quote = withError(out.quote, 'trade');
  if (out.master) out.master = withError(out.master, 'order');
  if (Array.isArray(out.copiers)) {
    out.copiers = out.copiers.map((c) => withLastError(withError(c, 'order')));
  }
  if (Array.isArray(out.watched_masters)) out.watched_masters = out.watched_masters.map(withLastError);
  if (Array.isArray(out.recent_events)) {
    out.recent_events = out.recent_events.map((e) => (e?.detail && (e.status === 'error' || e.status === 'failed')
      ? { ...e, detail: terminalErrorMessage(e.detail, { kind: 'order' }) }
      : e));
  }
  return out;
}

export const cleanExecution = (row) => withError(row, 'order');
