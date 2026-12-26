/** Shared CORS for Edge Functions — mirror Vercel api/_cors.js allowlist (no *). */

const ALLOWED_ORIGINS = new Set([
  'https://desk.finhubkh.com',
  'https://journal.finhubkh.com',
  'https://admin.finhubkh.com',
  'https://finhubjournal.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
]);

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const host = new URL(origin).hostname;
    return host === 'finhubjournal.vercel.app'
      || /^finhubjournal(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(host);
  } catch {
    return false;
  }
}

/** Build CORS headers for a request Origin (empty ACAO when not allowlisted). */
export function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-embed-secret, x-sync-secret',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

/** @deprecated Prefer corsHeadersFor(req) — kept for call sites that pass a Request. */
export const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://desk.finhubkh.com',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-embed-secret, x-sync-secret',
};

export function jsonResponse(body: unknown, status = 200, req?: Request) {
  const cors = req ? corsHeadersFor(req) : corsHeaders;
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
