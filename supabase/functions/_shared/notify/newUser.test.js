import { describe, expect, it, vi } from 'vitest';
import {
  escapeHtml,
  formatCambodiaTime,
  formatNewUserMessage,
  handleNewUserNotify,
  resolveDisplayName,
  timingSafeEqualString,
} from './newUser.js';

describe('newUser Telegram notification helper', () => {
  it('resolves display name across display_name, full_name, name, email prefix, and fallback', () => {
    expect(resolveDisplayName({ displayName: 'Sokha', fullName: 'Other', email: 'a@b.com' })).toBe('Sokha');
    expect(resolveDisplayName({ displayName: '  ', fullName: 'Bunkheang Heng', email: 'a@b.com' })).toBe('Bunkheang Heng');
    expect(resolveDisplayName({ name: 'Dara', email: 'a@b.com' })).toBe('Dara');
    expect(resolveDisplayName({ email: 'trader99@gmail.com' })).toBe('trader99');
    expect(resolveDisplayName({})).toBe('New Trader');
  });

  it('escapes HTML special characters in user-provided names', () => {
    expect(escapeHtml('<script>A & B</script>')).toBe('&lt;script&gt;A &amp; B&lt;/script&gt;');
    const msg = formatNewUserMessage({
      displayName: 'Tom & <Jerry>',
      email: 'tom@example.com',
      provider: 'google',
      totalUsers: 58,
      createdAt: '2026-12-24T05:00:00Z',
    });
    expect(msg).toContain('<b>[FinHubKh Journal] New User Registered</b>');
    expect(msg).toContain('<b>Name:</b> Tom &amp; &lt;Jerry&gt;');
    expect(msg).toContain('<b>Email:</b> <code>tom@example.com</code>');
    expect(msg).toContain('<b>Method:</b> <code>google</code>');
    expect(msg).toContain('<b>Total Users:</b> <code>#58</code>');
    expect(msg).toContain('2026-12-24 12:00:00 ICT');
  });

  it('formats UTC timestamps to Cambodia ICT (UTC+7)', () => {
    expect(formatCambodiaTime('2026-12-23T17:30:05Z')).toBe('2026-12-24 00:30:05 ICT');
  });

  it('compares secrets in constant time', () => {
    expect(timingSafeEqualString('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqualString('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqualString('abc', 'abcdef')).toBe(false);
    expect(timingSafeEqualString('', '')).toBe(true);
  });

  it('rejects non-POST or unauthorized requests', async () => {
    const env = { notifySecret: 's3cr3t', telegramBotToken: 'bot', telegramChatId: '123' };

    const getRes = await handleNewUserNotify(new Request('https://x.test', { method: 'GET' }), env);
    expect(getRes.status).toBe(405);

    const badAuth = await handleNewUserNotify(
      new Request('https://x.test', {
        method: 'POST',
        headers: { 'x-notify-secret': 'wrong' },
        body: JSON.stringify({ display_name: 'Ada' }),
      }),
      env,
    );
    expect(badAuth.status).toBe(401);
  });

  it('sends formatted Telegram HTML message on valid POST', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{"ok":true}' });
    const req = new Request('https://x.test/notify-new-user', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-notify-secret': 's3cr3t' },
      body: JSON.stringify({
        display_name: 'Chan Dara',
        email: 'dara@finhubkh.com',
        provider: 'email',
        total_users: 59,
        created_at: '2026-12-24T05:10:00Z',
      }),
    });

    const res = await handleNewUserNotify(
      req,
      { notifySecret: 's3cr3t', telegramBotToken: '123:ABC', telegramChatId: '999' },
      { fetchImpl },
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, sent: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/bot123:ABC/sendMessage');
    const payload = JSON.parse(init.body);
    expect(payload.chat_id).toBe('999');
    expect(payload.parse_mode).toBe('HTML');
    expect(payload.text).toContain('Chan Dara');
    expect(payload.text).toContain('#59');
  });
});
