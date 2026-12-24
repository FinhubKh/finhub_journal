/**
 * Pure handler for new-user Telegram signup notifications.
 * Kept runtime-neutral (no Deno globals) so Vitest tests it directly.
 */

const TELEGRAM_API_BASE = 'https://api.telegram.org';

export function escapeHtml(input) {
  return String(input ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function timingSafeEqualString(a, b) {
  const enc = new TextEncoder();
  const aBytes = enc.encode(String(a ?? ''));
  const bBytes = enc.encode(String(b ?? ''));
  const len = Math.max(aBytes.length, bBytes.length, 1);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function resolveDisplayName({ displayName, fullName, name, email } = {}) {
  for (const candidate of [displayName, fullName, name]) {
    const clean = String(candidate ?? '').trim();
    if (clean) return clean;
  }
  const emailStr = String(email ?? '').trim();
  if (emailStr.includes('@')) {
    const prefix = emailStr.split('@')[0].trim();
    if (prefix) return prefix;
  }
  return 'New Trader';
}

export function formatCambodiaTime(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  // Asia/Phnom_Penh is fixed UTC+7 (no DST).
  const ict = new Date(valid.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${ict.getUTCFullYear()}-${pad(ict.getUTCMonth() + 1)}-${pad(ict.getUTCDate())} `
    + `${pad(ict.getUTCHours())}:${pad(ict.getUTCMinutes())}:${pad(ict.getUTCSeconds())} ICT`
  );
}

export function formatNewUserMessage({
  displayName,
  fullName,
  name,
  email,
  provider,
  totalUsers,
  createdAt,
  isTest = false,
} = {}) {
  const resolvedName = resolveDisplayName({ displayName, fullName, name, email });
  const cleanEmail = String(email ?? '').trim();
  const cleanProvider = String(provider ?? '').trim() || 'email';
  const countNum = Number(totalUsers);
  const ts = formatCambodiaTime(createdAt);

  const heading = isTest
    ? '🧪 <b>[FinHubKh Journal] New User Alert Connected</b>'
    : '🎉 <b>[FinHubKh Journal] New User Registered</b>';

  const lines = [
    heading,
    `<b>Name:</b> ${escapeHtml(resolvedName)}`,
  ];
  if (cleanEmail) {
    lines.push(`<b>Email:</b> <code>${escapeHtml(cleanEmail)}</code>`);
  }
  lines.push(`<b>Method:</b> <code>${escapeHtml(cleanProvider)}</code>`);
  if (Number.isFinite(countNum) && countNum > 0) {
    lines.push(`<b>Total Users:</b> <code>#${Math.floor(countNum)}</code>`);
  }
  lines.push(`<b>Time:</b> <code>${escapeHtml(ts)}</code>`);
  return lines.join('\n');
}

export async function sendTelegramMessage({
  botToken,
  chatId,
  htmlText,
  fetchImpl = fetch,
}) {
  const token = String(botToken ?? '').trim();
  const chat = String(chatId ?? '').trim();
  if (!token || !chat) {
    return { sent: false, reason: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured' };
  }

  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { sent: false, reason: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export async function handleNewUserNotify(req, env, deps = {}) {
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const expectedSecret = String(env?.notifySecret ?? '').trim();
  const providedSecret = req.headers.get('x-notify-secret') || '';
  if (!expectedSecret || !timingSafeEqualString(providedSecret, expectedSecret)) {
    return json({ error: 'Unauthorized' }, 401);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return json({ error: 'JSON object body required' }, 400);
  }

  const htmlText = formatNewUserMessage({
    displayName: body.display_name,
    fullName: body.full_name,
    name: body.name,
    email: body.email,
    provider: body.provider,
    totalUsers: body.total_users,
    createdAt: body.created_at,
    isTest: Boolean(body.test),
  });

  const result = await sendTelegramMessage({
    botToken: env?.telegramBotToken,
    chatId: env?.telegramChatId,
    htmlText,
    fetchImpl: deps.fetchImpl || fetch,
  });

  if (!result.sent) {
    return json({ ok: false, sent: false, reason: result.reason }, 502);
  }
  return json({ ok: true, sent: true }, 200);
}
