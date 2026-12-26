# Tier payments with CutLuy (KHQR)

Status: design approved 2026-12-20. Builds on [the tiers foundation](2026-12-17-tiers-foundation.md),
which decides who has which plan; this adds paying for Pro and Ultra.

## Decisions

| Question | Decision |
|---|---|
| How users pay | A QR popup inside the app (CutLuy's hosted page is offered as a link in it) |
| Renewal | KHQR payments are one-off, so a plan renews by paying again. Monthly adds 1 month, yearly 1 year; paying early adds the time on top |
| Upgrading mid-period (Pro → Ultra) | Ultra starts today; the unused Pro time comes off the Ultra price |
| Downgrading mid-period (Ultra → Pro) | Not sold while the higher plan runs: "You're on Ultra until X" |
| Where the code runs | A new Supabase Edge Function `billing` (same deploy, secrets and database access as `coach`) |

Prices come from the `plans` table (server side, never from the browser). Today (2026-12-22 migrations): Pro
$9.99 / month or $99.99 / year, Ultra $199.99 / month or $1,999.99 / year. USD only.

## CutLuy in one paragraph

`POST https://cutluy.com/v1/payments` with `Authorization: Bearer <key>` and `{ amount, reference_id, metadata,
idempotency_key }` returns `{ id, status: 'pending', amount, currency, checkout_url, qr_string }`.
`GET /v1/payments/:id` reads one. Statuses: `pending`, `scanned` (opened in the bank app, **not paid**), `paid`,
`expired`, `failed`. Webhooks `payment.completed | scanned | expired | failed` carry
`X-CutLuy-Signature: t=<unix>,v1=<hex>`, the hex HMAC-SHA256 of `` `${t}.${rawBody}` `` with the endpoint secret.
Non-2xx deliveries are retried with backoff up to 8 times. Errors are `{ error, message }`; creates are limited to
60 a minute per key, reads to 600.

## Database (migration `2026-12-20_payments.sql`)

### `payments`: one row per QR we create

| Column | Notes |
|---|---|
| `id uuid pk` | Our order id. Sent to CutLuy as `reference_id` and `idempotency_key` |
| `user_id uuid` | `auth.users`, on delete cascade |
| `plan_key text`, `interval text` | `pro` / `ultra`; `month` / `year` |
| `price_cents`, `credit_cents`, `amount_cents int` | `amount = price − credit` (what the QR asks for) |
| `credit_from_plan text` | The plan the credit was computed against (null without credit) |
| `cutluy_id text unique` | Null until CutLuy answers |
| `status text` | `pending`, `scanned`, `paid`, `expired`, `failed` |
| `qr_string`, `checkout_url text` | For reopening the popup |
| `period_start`, `period_end timestamptz` | What this payment bought; set when applied |
| `paid_at`, `applied_at`, `created_at`, `updated_at` | |

RLS: users read their own rows (the popup polls this); only the service role writes. Index on
`(user_id, created_at desc)`.

### `payment_events`: one row per webhook delivery

`id bigserial`, `cutluy_id text`, `event text`, `body jsonb`, `received_at`, `processed_at`, `attempts int`,
`next_attempt_at timestamptz`, `last_error text`. **Unique `(cutluy_id, event)`**: a repeat delivery is
`on conflict do nothing`. Service role only.

### `subscriptions`

Unchanged shape. A paid plan writes `provider = 'cutluy'`, `provider_ref = <cutluy id>`, `status = 'active'`.

### Functions (service role only)

- **`billing_quote(p_user, p_plan, p_interval)`** → `{ ok, price_cents, credit_cents, amount_cents }` or
  `{ ok: false, reason }`. Reasons: `unknown_plan`, `free_plan`, `downgrade` (with the current plan and end date),
  `no_end_date` (a hand-set plan with no end can't be extended). Rules:
  - The current plan is `user_plan_key(p_user)`; its rank is `plans.sort_order`.
  - **Same plan** (renewal, either interval): price only, no credit.
  - **Higher plan** (upgrade): credit = for each `paid` payment of the current plan whose `period_end > now()`,
    `amount_cents × (period_end − greatest(period_start, now())) / (period_end − period_start)`, summed and rounded
    down to the cent. Hand-set (`manual`) plans give no credit.
  - `amount_cents = greatest(price_cents − credit_cents, 100)` (at least $1).
- **`apply_payment(p_order uuid)`** → the new `current_period_end`. Locks the payment row; returns the stored
  period if `applied_at` is set (applying twice changes nothing). Otherwise:
  - same plan as now and still running: `start = current_period_end`; else `start = now()`;
  - `end = start + interval '1 month'` or `'1 year'`;
  - a credited payment whose `credit_from_plan` is no longer the current plan (a second discounted QR, or the
    old plan lapsed) is recorded as paid with no period and returns null, like a lower plan: review by hand;
  - switching to a different plan ends the user's other running paid periods (`period_end = now()`), so the same
    time is never credited twice;
  - upserts `subscriptions` (`plan_key`, `status = 'active'`, `provider = 'cutluy'`, `provider_ref`,
    `current_period_end = end`, `updated_by = null`), sets `period_start`, `period_end`, `applied_at`,
    `status = 'paid'`.

## The `billing` Edge Function

Shared, tested JS lives in `supabase/functions/_shared/billing/` (like the coach): `signature.js`, `cutluy.js`
(the API client), `webhook.js` (handler with injected dependencies), `checkout.js`. Deployed with
`--no-verify-jwt`; each route does its own auth.

### `POST /billing/checkout` `{ plan, interval }`

1. Signed-in user (Supabase JWT), else 401. `BILLING_ENABLED` not `true` → `{ error: 'billing_off' }`.
2. At most 5 new QRs per user per 10 minutes (counted from `payments`) → `{ error: 'too_many' }`.
3. `billing_quote`; a refusal goes back as is (`downgrade`, `no_end_date`, …).
4. **Reuse**: a `pending` or `scanned` payment of this user with the same plan, interval and amount, created in the
   last 10 minutes, is returned instead of a new one.
5. Insert the `payments` row (`pending`), then `POST /v1/payments` with `amount = amount_cents / 100`,
   `reference_id = idempotency_key = id`, `metadata = { user_id, plan, interval }`. Store `cutluy_id`,
   `qr_string`, `checkout_url`.
6. Answer `{ payment: { id, plan, interval, price_cents, credit_cents, amount_cents, status, qr_string,
   checkout_url } }`.

CutLuy errors (the `payments` row is marked `failed`):

| CutLuy | Logged | User sees |
|---|---|---|
| 402 `quota_exceeded` | error: quota used up | "Payments are paused for a moment. Please try again later." |
| 401 `unauthorized` / 403 `account_suspended` | error: configuration | same |
| 429 `rate_limited` | warn, with `Retry-After` | "Busy, try again in N seconds" (`{ error: 'busy', retry_after }`); no retry loop |
| network / 5xx | warn | "Couldn't reach the payment service. Try again." |

### `POST /billing/webhook`

1. **Raw body first**: `await req.text()`; nothing parses it before the check.
2. Parse `X-CutLuy-Signature` (`t=…,v1=…`, any number of `v1`). Reject (401) when `t` is missing, more than
   5 minutes from now in either direction, or no `v1` equals the HMAC-SHA256 hex of `` `${t}.${raw}` `` with
   `CUTLUY_WEBHOOK_SECRET`. The comparison is **constant time** (fixed-length byte XOR over equal lengths).
3. Only then `JSON.parse`. Unknown event names → 200, ignored. The payment id is read from the body
   (`data.id`, else `payment.id`, else `id`; the exact shape is confirmed with a test delivery at rollout).
4. Insert into `payment_events` (`on conflict do nothing`) and **answer 200 at once**.
5. Process in the background with `EdgeRuntime.waitUntil(processEvent(…))`.

### Processing an event (`processEvent`, also used by the sweep)

- **`payment.completed`**: `GET /v1/payments/:id`. Only when CutLuy says `paid`, `currency = 'USD'`, the amount
  equals our `amount_cents` and `reference_id` is our order id: `apply_payment(order)`. If CutLuy doesn't say paid
  yet, try again later. A mismatch (amount, reference) is logged as an error and not applied.
- **`payment.scanned`**: `status = 'scanned'` if it is `pending`.
- **`payment.expired` / `payment.failed`**: that status, if it is `pending` or `scanned`.
- A `paid` payment never changes status again.
- Success sets `processed_at`. Failure sets `last_error`, `attempts + 1` and `next_attempt_at` (1, 2, 4, … minutes,
  or CutLuy's `Retry-After` on a 429), up to 30 attempts (the wait is capped at one hour, so about a day).

### `POST /billing/sweep` (pg_cron, every minute, `x-sync-secret`)

Processes up to 20 events with `processed_at is null and next_attempt_at <= now()`. This catches a background job
that died and any 429 or timeout, so a paid QR is never left without its plan. `backend/ops/billing_cron.sql`,
same pattern as `coach_cron.sql` (Vault `billing_sync_secret`).

## Web app

- **`src/api/billing.js`**: `startCheckout(plan, interval)`, `getPayment(id)` (reads our `payments` row).
- **`CheckoutModal.jsx`** (v2), opened by Upgrade / Renew:
  - plan, interval, price, a credit line ("−$9.20 for unused Pro time") and the total;
  - the QR drawn from `qr_string` (new dependency `qrcode`), "Scan with ABA or any KHQR bank app", and
    "Open payment page ↗" (`checkout_url`);
  - polls `getPayment` every 3 seconds while open (stops after 15 minutes or on a final status):
    `scanned` → "Opened in your bank app. Waiting for payment…"; `paid` → "You're on Pro until 20 Jan 2027" and
    the entitlements reload; `expired` / `failed` → "This QR has expired" with "Get a new QR".
  - error messages from the table above; `billing_off` → "Payments open soon".
- **Pricing page**: for signed-in users, `PlanButton` opens the modal: "Upgrade" on a higher plan, "Renew" on their
  own paid plan (any time: early renewal adds on top). A lower plan while a higher one runs: "Included".
  Signed-out users keep "Sign up".
- **Settings plan card**: "Pro · until 20 Jan 2027"; a Renew button appears when 7 days or fewer are left
  (the reminder; renewing earlier is done from the pricing page).
- Pure helpers in `src/lib/billingView.js` (labels, renew window, status text), tested.

## Secrets and config

Supabase secrets (set by the user): `CUTLUY_API_KEY`, `CUTLUY_WEBHOOK_SECRET`, `BILLING_SYNC_SECRET`,
`BILLING_ENABLED=true`. Optional `CUTLUY_BASE_URL` (default `https://cutluy.com`). Vault: `billing_sync_secret`.
The API key and secret are never in code, logs or the browser.

Webhook URL to register in CutLuy: `https://eetscgfsqppcwlrzfiqh.supabase.co/functions/v1/billing/webhook`.

## Testing

- Vitest, `_shared/billing`: signature (good, wrong secret, changed body, old and future `t`, several `v1`,
  malformed header); CutLuy client (201, 402, 401, 403, 429 with `Retry-After`, network error); webhook handler
  (unsigned → 401, duplicate → 200 and processed once, unknown event ignored); `processEvent` (paid applies once,
  amount mismatch refused, not-paid-yet retried, `scanned` after `paid` ignored, backoff); checkout (reuse,
  rate limit, refusals).
- SQL harness `backend/migrations/tests/payments/`: quote (renewal, upgrade credit, stacked periods, manual plan,
  downgrade, $1 floor), `apply_payment` (extend running plan, lapsed plan starts today, upgrade starts today,
  twice = once), RLS (own rows only, no writes).
- Web: `billingView` helpers (labels, renew window, status text).
- End to end: there is no CutLuy sandbox, so the first real test is the owner buying Pro monthly ($9.99) on the
  live site, checked in `payments`, `payment_events` and `subscriptions`.

## Rollout

1. Apply the migration (needs the user's OK), set the secrets (the user), deploy `billing`, run
   `billing_cron.sql`.
2. Register the webhook URL in CutLuy; send a test delivery and check the body shape in `payment_events`.
3. Deploy the web app. Until `BILLING_ENABLED=true` is set, the popup says "Payments open soon".
4. Set `BILLING_ENABLED=true`; the owner buys Pro monthly as the first real payment.

## Not in this version

Email or in-app reminders before a plan ends, refunds, receipts and invoices, an admin view of payments and CutLuy
usage (`GET /v1/usage`), riel prices.
