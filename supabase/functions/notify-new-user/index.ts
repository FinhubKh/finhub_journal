// ============================================================
// FinhubKH Journal — notify-new-user Edge Function
// Called asynchronously via pg_net from the auth.users AFTER INSERT
// trigger whenever a new user registers (Web, Mobile, email, or OAuth).
// Sends a Telegram alert to the same ops bot/chat used for bridge errors.
// Locked down with x-notify-secret header — not for public/browser use.
// ============================================================

import { handleNewUserNotify } from '../_shared/notify/newUser.js';

Deno.serve((req) =>
  handleNewUserNotify(req, {
    notifySecret: Deno.env.get('NOTIFY_NEW_USER_SECRET') ?? '',
    telegramBotToken: Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '',
    telegramChatId: Deno.env.get('TELEGRAM_CHAT_ID') ?? '',
  }),
);
