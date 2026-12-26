# Tier payments with CutLuy: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users on the web app pay for Pro or Ultra (monthly or yearly) with a KHQR code from CutLuy, and the plan
switches on by itself once the money has moved.

**Architecture:** A new Supabase Edge Function `billing` (Deno) with three routes: `checkout` (signed-in user),
`webhook` (CutLuy, signed) and `sweep` (pg_cron). All logic lives in plain, Vitest-tested JS under
`supabase/functions/_shared/billing/`, with the database and CutLuy injected; `index.ts` only wires them in. The
database decides prices, credit and plan periods (`billing_quote`, `apply_payment`). The web app shows a QR popup
and polls its own `payments` row.

**Tech stack:** Postgres 17 on Supabase (SQL harness on local Postgres 14), Deno Edge Functions, Web Crypto HMAC,
React 19 + Vite, Vitest, `qrcode` (new dependency).

**Spec:** [2026-12-20-tier-payments-cutluy.md](2026-12-20-tier-payments-cutluy.md). The migration is
`2026-12-26_payments.sql`. The code blocks below are as first planned; the spec and the code are current.

**Ground rules (from CLAUDE.md):**
- Work only in the worktree `.claude/worktrees/tier-payments` (branch `tier-payments`).
- Commit only your own paths: `git add <exact new paths>` then `git commit -m "…" -- <paths>`. Never `git add -A`.
- Every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Subagents never touch live systems**: no `supabase db query --linked`, no `supabase functions deploy`, no
  `supabase secrets`, no Vercel. Task 13 is done by the main session with the user.
- Never put an API key or secret in code, a command line, a log line or chat.

---

## File map

| File | Job |
|---|---|
| `backend/migrations/2026-12-26_payments.sql` | Tables `payments`, `payment_events`; functions `billing_quote`, `apply_payment`, `claim_payment_events`, `claim_open_payments` |
| `backend/migrations/tests/payments/{run.sh,stubs.sql,checks.sql}` | Throwaway-Postgres checks for the migration |
| `supabase/functions/_shared/billing/signature.js` | Parse and verify `X-CutLuy-Signature` |
| `supabase/functions/_shared/billing/cutluy.js` | CutLuy API client, errors, `Retry-After`, amount helpers |
| `supabase/functions/_shared/billing/events.js` | Turn a stored webhook event into database changes; retries; sweep |
| `supabase/functions/_shared/billing/webhook.js` | The webhook route: raw body, verify, store, answer, process in background |
| `supabase/functions/_shared/billing/checkout.js` | The checkout route: quote, reuse, rate limit, create the QR |
| `supabase/functions/_shared/billing/routes.js` | Route by path; the sweep's secret |
| `supabase/functions/_shared/billing/*.test.js` | Vitest for each module |
| `supabase/functions/billing/index.ts` | Wires Supabase and CutLuy into the routes |
| `backend/ops/billing_cron.sql` | pg_cron job: sweep every minute |
| `src/api/billing.js` | `startCheckout`, `getPayment` |
| `src/lib/billingView.js` (+ test) | Labels, messages, button choice, renew window |
| `src/v2/pages/pricing/CheckoutModal.jsx` | The QR popup |
| `src/v2/pages/pricing/PricingPage.jsx`, `pricing.css` | Upgrade/Renew buttons open the popup; FAQ |
| `src/v2/pages/settings/PlanCard.jsx` | "Pro · until …" and Renew |
| `src/lib/pricing.js` | Remove the unused `UPGRADE_CONTACT_URL` |

---

### Task 1: Database: payments, events, quote and apply

**Files:**
- Create: `backend/migrations/2026-12-26_payments.sql`
- Create: `backend/migrations/tests/payments/run.sh`, `backend/migrations/tests/payments/stubs.sql`,
  `backend/migrations/tests/payments/checks.sql`
- Modify: `backend/migrations/tests/tiers/stubs.sql`: also emulate Supabase's default grant on sequences
  (`alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`), so the
  check that API roles cannot use `payment_events_id_seq` means something. `tiers/run.sh` must still pass.

- [ ] **Step 1: Write the harness and the failing checks**

`backend/migrations/tests/payments/run.sh`:

```sh
#!/bin/sh
# Checks backend/migrations/2026-12-26_payments.sql on a throwaway local Postgres (14+): the tiers stubs and
# migrations it builds on, the migration twice (must be re-runnable), then checks.sql.
# Usage: sh backend/migrations/tests/payments/run.sh   (PG_BIN overrides the bin dir)
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
M="$HERE/../.."
PG="${PG_BIN:-$(dirname "$(command -v postgres)")}"
PORT=""
for p in $(seq 54450 54499); do
  if ! lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT="$p"; break; fi
done
[ -n "$PORT" ] || { echo "No free port" >&2; exit 1; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/payments-pgtest.XXXXXX")"
STARTED=0
cleanup() {
  status=$?
  if [ "$STARTED" = 1 ]; then "$PG/pg_ctl" -D "$WORK/data" -m fast -w stop >/dev/null 2>&1 || true; fi
  if [ "$status" != 0 ] && [ -f "$WORK/server.log" ]; then tail -n 20 "$WORK/server.log" >&2; fi
  case "$WORK" in */payments-pgtest.*) rm -rf "$WORK" ;; esac
  exit "$status"
}
trap cleanup EXIT INT TERM
"$PG/initdb" -D "$WORK/data" -U postgres --auth=trust --no-locale -E UTF8 >"$WORK/initdb.log"
"$PG/pg_ctl" -D "$WORK/data" -l "$WORK/server.log" -w -o "-c listen_addresses=127.0.0.1 -c port=$PORT -c unix_socket_directories=''" start >/dev/null
STARTED=1
PSQL="$PG/psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres"
$PSQL -f "$HERE/../tiers/stubs.sql"
$PSQL -f "$HERE/stubs.sql"
$PSQL -f "$M/2026-10-23_admin_user_limits.sql"
$PSQL -f "$M/2026-12-17_tiers.sql"
$PSQL -f "$M/2026-12-19_plans_yearly_prices.sql"
$PSQL -f "$M/2026-12-22_pro_price_999.sql"
$PSQL -f "$M/2026-12-22_yearly_prices_99.sql"
echo "migration, first run";  $PSQL -f "$M/2026-12-26_payments.sql"
echo "migration, second run"; $PSQL -c "set client_min_messages = warning" -f "$M/2026-12-26_payments.sql"
$PSQL -f "$HERE/checks.sql"
```

`backend/migrations/tests/payments/stubs.sql`:

```sql
-- One more user on top of the tiers stubs (u1, u2, admin): u3 gets a hand-set plan with no end date.
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
-- u4..u13 each exercise one rule on rows that checks.sql sets up directly.
insert into auth.users select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(4, 13) n;
insert into public.profiles (id, email, role) values ('00000000-0000-0000-0000-000000000003', 'c@x', 'user');
```

`backend/migrations/tests/payments/checks.sql`:

```sql
\set u1 '00000000-0000-0000-0000-000000000001'
\set u2 '00000000-0000-0000-0000-000000000002'
\set u3 '00000000-0000-0000-0000-000000000003'
\set u4 '00000000-0000-0000-0000-000000000004'
\set u5 '00000000-0000-0000-0000-000000000005'
\set u6 '00000000-0000-0000-0000-000000000006'
\set u7 '00000000-0000-0000-0000-000000000007'
\set u8 '00000000-0000-0000-0000-000000000008'
\set u9 '00000000-0000-0000-0000-000000000009'
\set u10 '00000000-0000-0000-0000-000000000010'
\set u11 '00000000-0000-0000-0000-000000000011'
\set u12 '00000000-0000-0000-0000-000000000012'
\set u13 '00000000-0000-0000-0000-000000000013'
\set admin '00000000-0000-0000-0000-0000000000ad'

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.near(a timestamptz, b timestamptz, secs numeric default 120) returns boolean language sql as $$
  select abs(extract(epoch from (a - b))) < secs $$;
-- Seconds in one month from now (what apply_payment converts bonus value against).
create function pg_temp.month_secs() returns numeric language sql as $$
  select extract(epoch from ((now() + interval '1 month') - now())) $$;
-- A QR made the way the checkout route makes it: amounts from billing_quote.
create function pg_temp.quote_insert(p_id uuid, p_user uuid, p_plan text, p_interval text, p_cutluy text)
returns jsonb language plpgsql as $$
declare q jsonb := public.billing_quote(p_user, p_plan, p_interval);
begin
  if (q ->> 'ok')::boolean is not true then raise exception 'FAIL: no quote for %: %', p_plan, q; end if;
  insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
  values (p_id, p_user, p_plan, p_interval, (q ->> 'price_cents')::int, (q ->> 'credit_cents')::int,
          case when (q ->> 'credit_cents')::int > 0 then q ->> 'current_plan' end, (q ->> 'amount_cents')::int, p_cutluy);
  return q;
end $$;

-- A plan priced under $1, ranked above Ultra, only for the floor checks.
insert into public.plans (key, name, sort_order, price_cents) values ('mini', 'Mini', 4, 50);

-- ── The server (service role) ──────────────────────────────────────────────
set role service_role;

select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') = '{"ok": true, "price_cents": 999, "credit_cents": 0, "amount_cents": 999, "bonus_cents": 0, "current_plan": "basic"}'::jsonb, 'basic -> pro monthly is full price');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'year') ->> 'amount_cents')::int = 9999, 'pro yearly is 9999');
select pg_temp.expect(public.billing_quote(:'u1', 'basic', 'month') ->> 'reason' = 'free_plan', 'basic cannot be bought');
select pg_temp.expect(public.billing_quote(:'u1', 'gold', 'month') ->> 'reason' = 'unknown_plan', 'unknown plan refused');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'week') ->> 'reason' = 'bad_interval', 'unknown interval refused');

-- First payment: Pro monthly starts now.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000001', :'u1', 'pro', 'month', 999, 999, 'c1');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect((select plan_key = 'pro' and provider = 'cutluy' and provider_ref = 'c1' and status = 'active'
  from public.subscriptions where user_id = :'u1'), 'payment switches the plan on');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month'), 'monthly runs one month');
select pg_temp.expect((select status = 'paid' and applied_at is not null and paid_at is not null and review_reason is null and bonus_seconds = 0
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'payment marked paid and applied');

-- Applying twice changes nothing.
do $$
declare first_end timestamptz; second_end timestamptz;
begin
  select current_period_end into first_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000000001';
  second_end := public.apply_payment('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.expect(second_end = first_end, 'second apply returns the stored end');
  perform pg_temp.expect((select current_period_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000000001') = first_end, 'second apply does not extend');
end $$;

-- Early renewal (yearly) adds a year on top of the running month.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000002', :'u1', 'pro', 'year', 9999, 9999, 'c2');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000002');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month' + interval '1 year'), 'renewal stacks on the current end');
select pg_temp.expect((select period_start from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000002')
  = (select period_end from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'renewal starts where the last period ends');

-- Upgrade to Ultra: the unused Pro time (almost all of 999 + all of 9999) comes off.
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int between 10990 and 10998, 'unused pro time is credited');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'amount_cents')::int
  = 19999 - (public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int, 'amount = price - credit');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'bonus_cents')::int = 0, 'under the cap: no bonus');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'credit_cents')::int = 0, 'renewal gets no credit');

-- A Pro QR made before the upgrade, paid after it.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000004', :'u1', 'pro', 'month', 999, 999, 'c4');

select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000003', :'u1', 'ultra', 'month', 'c3');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000003');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'upgrade switches to ultra');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u1'), now() + interval '1 month'), 'upgrade starts today');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'reason' = 'downgrade', 'no downgrade while ultra runs');
select pg_temp.expect(public.billing_quote(:'u1', 'pro', 'month') ->> 'current_plan' = 'ultra', 'downgrade names the current plan');
select pg_temp.expect((public.billing_quote(:'u1', 'pro', 'month') ->> 'current_period_end')::timestamptz
  = (select current_period_end from public.subscriptions where user_id = :'u1'), 'downgrade returns the current period end');

select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000004') is null, 'lower plan paid during a higher one: no period');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'ultra', 'lower plan does not replace ultra');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'lower_plan'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000004'), 'lower plan payment is recorded as paid, for review');

-- The upgrade ended the Pro periods (so that time cannot be credited again) and kept what each one bought.
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(ended_at, now()) and ended_at <= now()
    and ended_by = 'aaaaaaaa-0000-0000-0000-000000000003')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')), 'upgrade ends the pro periods');
select pg_temp.expect((select pg_temp.near(period_start, now() + interval '1 month') and pg_temp.near(period_end, now() + interval '1 month' + interval '1 year')
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'an ended period keeps what it bought');

-- Ended periods are worth nothing, even while the subscription is still on their plan.
update public.subscriptions set plan_key = 'pro' where user_id = :'u1';
select pg_temp.expect(public.billing_quote(:'u1', 'ultra', 'month') ->> 'current_plan' = 'pro'
  and (public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int = 0, 'ended periods give no credit');
update public.subscriptions set plan_key = 'ultra' where user_id = :'u1';

update public.subscriptions set current_period_end = now() - interval '1 day' where user_id = :'u1';
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000007', :'u1', 'pro', 'month', 999, 999, 'c7');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000007');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u1') = 'pro', 'back on pro after the lapse');
select pg_temp.expect((select bool_and(ended_by = 'aaaaaaaa-0000-0000-0000-000000000003')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')), 'an ended period is not ended again');
select pg_temp.expect((select ended_by = 'aaaaaaaa-0000-0000-0000-000000000007'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 'the lapse-then-pro switch ends the running ultra period');
select pg_temp.expect((public.billing_quote(:'u1', 'ultra', 'month') ->> 'credit_cents')::int between 990 and 999, 'credit only from the new pro period, not the old yearly one');

-- Two discounted Ultra QRs made while on Pro: only the first one paid is applied.
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000008', :'u1', 'ultra', 'month', 'c8');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000009', :'u1', 'ultra', 'year', 'c9');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000008');
select pg_temp.expect((select plan_key = 'ultra' and pg_temp.near(current_period_end, now() + interval '1 month')
  from public.subscriptions where user_id = :'u1'), 'first discounted QR upgrades for one month');
select current_period_end as ultra_end from public.subscriptions where user_id = :'u1' \gset
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000009') is null, 'second discounted QR is not applied');
select pg_temp.expect((select current_period_end from public.subscriptions where user_id = :'u1') = :'ultra_end'::timestamptz, 'second discounted QR does not extend');
select pg_temp.expect((select status = 'paid' and paid_at is not null and applied_at is not null and period_start is null and period_end is null
    and review_reason = 'stale_credit'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000009'), 'second discounted QR is recorded as paid, for review');

-- The $1 floor: credit larger than the price. The value over the cap is quoted as bonus.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000005', :'u2', 'pro', 'year', 30000, 30000, 'c5');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000005');
select public.billing_quote(:'u2', 'ultra', 'month') as q2 \gset
select pg_temp.expect((:'q2'::jsonb - 'bonus_cents') = '{"ok": true, "price_cents": 19999, "credit_cents": 19899, "amount_cents": 100, "current_plan": "pro"}'::jsonb, 'at least $1 is charged');
select pg_temp.expect((:'q2'::jsonb ->> 'bonus_cents')::int between 10095 and 10101, 'value over the cap is quoted as bonus');

-- A lapsed plan: renewing starts today, not at the old end.
update public.subscriptions set current_period_end = now() - interval '3 days' where user_id = :'u2';
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000006', :'u2', 'pro', 'month', 999, 999, 'c6');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u2'), now() + interval '1 month'), 'lapsed plan restarts today');

-- A hand-set plan with no end date.
insert into public.subscriptions (user_id, plan_key, status, provider) values (:'u3', 'pro', 'active', 'manual');
select pg_temp.expect(public.billing_quote(:'u3', 'pro', 'month') ->> 'reason' = 'no_end_date', 'no end date: nothing to renew');
select pg_temp.expect(public.billing_quote(:'u3', 'ultra', 'month') = '{"ok": false, "reason": "no_end_date", "current_plan": "pro"}'::jsonb, 'no end date: no upgrade either');
-- A Pro QR paid anyway (made before the admin change): kept for review, the open-ended plan is not shortened.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000015', :'u3', 'pro', 'month', 999, 999, 'c15');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000015') is null, 'same plan as an open-ended plan: no period');
select pg_temp.expect((select plan_key = 'pro' and provider = 'manual' and current_period_end is null
  from public.subscriptions where user_id = :'u3'), 'open-ended plan is not shortened');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'no_end_date'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000015'), 'open-ended plan payment is recorded as paid, for review');
-- An Ultra QR paid over it (made before the admin change): kept for review, the open-ended plan is not replaced.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000016', :'u3', 'ultra', 'month', 19999, 19999, 'c16');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000016') is null, 'upgrade over an open-ended plan: no period');
select pg_temp.expect((select plan_key = 'pro' and provider = 'manual' and current_period_end is null
  from public.subscriptions where user_id = :'u3'), 'open-ended plan is not replaced by an upgrade');
select pg_temp.expect((select status = 'paid' and applied_at is not null and period_start is null and period_end is null and review_reason = 'no_end_date'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000016'), 'upgrade over an open-ended plan is recorded as paid, for review');

-- A hand-set plan with an end date gives no credit, even with paid Pro periods still on record.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u4', 'pro', 'active', 'manual', now() + interval '20 days');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u4', 'pro', 'month', 999, 999, 'paid', now(), now() - interval '10 days', now() + interval '20 days');
select pg_temp.expect((public.billing_quote(:'u4', 'ultra', 'month') ->> 'credit_cents')::int = 0
  and (public.billing_quote(:'u4', 'ultra', 'month') ->> 'bonus_cents')::int = 0, 'manual subscription: no credit');

-- Credit is the unused share of the period: half used, half back.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u5', 'pro', 'active', 'cutluy', now() + interval '15 days');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u5', 'pro', 'month', 1000, 1000, 'paid', now(), now() - interval '15 days', now() + interval '15 days');
select pg_temp.expect((public.billing_quote(:'u5', 'ultra', 'month') ->> 'credit_cents')::int between 495 and 505, 'credit is prorated');

-- A discounted QR paid after the old plan lapsed: the credit is stale.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u6', 'pro', 'active', 'cutluy', now() - interval '1 day');
insert into public.payments (id, user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000010', :'u6', 'ultra', 'month', 19999, 500, 'pro', 19499, 'c10');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000010') is null, 'credit from a lapsed plan is not applied');
select pg_temp.expect((select plan_key from public.subscriptions where user_id = :'u6') = 'pro', 'stale credit does not switch the plan');
select pg_temp.expect((select status = 'paid' and paid_at is not null and applied_at is not null and period_start is null and period_end is null
    and review_reason = 'stale_credit'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000010'), 'stale credit payment is recorded as paid, for review');

-- A cutluy payment over a hand-set plan takes it over.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end, updated_by)
values (:'u7', 'pro', 'active', 'manual', now() + interval '5 days', :'admin');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000011', :'u7', 'pro', 'month', 999, 999, 'c11');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000011');
select pg_temp.expect((select updated_by is null and provider = 'cutluy' from public.subscriptions where user_id = :'u7'), 'payment resets updated_by and provider');

-- Set to Basic by hand while Pro periods run, then Pro bought again: the old periods end.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000012', :'u8', 'pro', 'month', 999, 999, 'c12'),
       ('aaaaaaaa-0000-0000-0000-000000000013', :'u8', 'pro', 'year', 9999, 9999, 'c13'),
       ('aaaaaaaa-0000-0000-0000-000000000014', :'u8', 'pro', 'month', 999, 999, 'c14');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000012');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000013');
update public.subscriptions set plan_key = 'basic' where user_id = :'u8';
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000014');
select pg_temp.expect((select count(*) = 2 and bool_and(pg_temp.near(ended_at, now()) and ended_by = 'aaaaaaaa-0000-0000-0000-000000000014')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000012', 'aaaaaaaa-0000-0000-0000-000000000013')), 'buying again from basic ends the old periods');
select pg_temp.expect((select pg_temp.near(period_end, now() + interval '1 month') from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000012')
  and (select pg_temp.near(period_end, now() + interval '1 month' + interval '1 year') from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000013'),
  'ended periods keep their bought end');
select pg_temp.expect((select pg_temp.near(period_end, now() + interval '1 month') and bonus_seconds = 0
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000014'), 'the new period runs one month');
select pg_temp.expect(pg_temp.near((select period_end from public.payments where user_id = :'u5'), now() + interval '15 days')
  and (select ended_at is null from public.payments where user_id = :'u5'), 'other users keep their periods');

-- Upgrade quoted, then a Pro renewal paid, then the Ultra paid: the renewal's value becomes extra Ultra time.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000020', :'u9', 'pro', 'month', 999, 999, 'c20');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000020');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000022', :'u9', 'ultra', 'month', 'c22');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000021', :'u9', 'pro', 'month', 999, 999, 'c21');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000021');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000022');
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u9'),
  now() + interval '1 month' + make_interval(secs => (pg_temp.month_secs() * 999 / 19999)::float8), 300),
  'a renewal paid after the quote becomes extra ultra time');
select pg_temp.expect((select bonus_seconds between floor(pg_temp.month_secs() * 998 / 19999) and floor(pg_temp.month_secs() * 999 / 19999)
    and period_end = (select current_period_end from public.subscriptions where user_id = :'u9')
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000022'), 'the bonus is recorded on the payment');
select pg_temp.expect((select count(*) = 2 and bool_and(ended_by = 'aaaaaaaa-0000-0000-0000-000000000022')
  from public.payments where id in ('aaaaaaaa-0000-0000-0000-000000000020', 'aaaaaaaa-0000-0000-0000-000000000021')), 'the upgrade ends both pro periods');

-- Pro years stacked beyond the cap, then Ultra monthly: the value over the cap is extra time, nothing lost.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
select ('aaaaaaaa-0000-0000-0000-00000000003' || n)::uuid, :'u10', 'pro', 'year', 9999, 9999, 'c3' || n from generate_series(0, 2) n;
select public.apply_payment(('aaaaaaaa-0000-0000-0000-00000000003' || n)::uuid) from generate_series(0, 2) n;
select pg_temp.expect(pg_temp.near((select current_period_end from public.subscriptions where user_id = :'u10'), now() + interval '3 years'), 'three pro years stacked');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000039', :'u10', 'ultra', 'month', 'c39') as q10 \gset
select pg_temp.expect((:'q10'::jsonb ->> 'credit_cents')::int = 19899 and (:'q10'::jsonb ->> 'amount_cents')::int = 100
  and (:'q10'::jsonb ->> 'bonus_cents')::int between 10090 and 10098, 'over the cap: credit capped, the rest quoted as bonus');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000039');
select pg_temp.expect((select abs(p.credit_cents + p.bonus_seconds::numeric * p.price_cents / pg_temp.month_secs() - 29997) <= 3
    and pg_temp.near(p.period_end, now() + interval '1 month' + make_interval(secs => p.bonus_seconds))
    and p.bonus_seconds > 0
  from public.payments p where p.id = 'aaaaaaaa-0000-0000-0000-000000000039'), 'stacked pro years beyond the cap become ultra time');

-- Plans under $1: the whole price is charged, credit is never negative.
select pg_temp.expect(public.billing_quote(:'u12', 'mini', 'month') = '{"ok": true, "price_cents": 50, "credit_cents": 0, "amount_cents": 50, "bonus_cents": 0, "current_plan": "basic"}'::jsonb, 'under $1: whole price, no negative credit');
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id)
values ('aaaaaaaa-0000-0000-0000-000000000040', :'u12', 'pro', 'month', 999, 999, 'c40');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000040');
select pg_temp.expect((public.billing_quote(:'u12', 'mini', 'month') ->> 'credit_cents')::int = 0
  and (public.billing_quote(:'u12', 'mini', 'month') ->> 'amount_cents')::int = 50
  and (public.billing_quote(:'u12', 'mini', 'month') ->> 'bonus_cents')::int between 990 and 999, 'under $1 upgrade: no negative credit');

-- Bonus time beyond 68 years (over 2^31 seconds) is stored, not an overflow.
insert into public.subscriptions (user_id, plan_key, status, provider, current_period_end)
values (:'u13', 'pro', 'active', 'cutluy', now() + interval '1 year');
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, applied_at, period_start, period_end)
values (:'u13', 'pro', 'year', 5000000, 5000000, 'paid', now(), now(), now() + interval '1 year');
select pg_temp.quote_insert('aaaaaaaa-0000-0000-0000-000000000041', :'u13', 'mini', 'month', 'c41');
select public.apply_payment('aaaaaaaa-0000-0000-0000-000000000041');
select pg_temp.expect((select bonus_seconds > 2147483647 and period_end > now() + interval '1000 years'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000041'), 'huge bonus time is stored');
select pg_temp.expect((select format_type(atttypid, atttypmod) = 'bigint' from pg_attribute
  where attrelid = 'public.payments'::regclass and attname = 'bonus_seconds'), 'bonus_seconds is bigint');

-- Money rules the table itself refuses to break.
do $$
declare u uuid := '00000000-0000-0000-0000-000000000011';
begin
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, amount_cents) values (u, 'pro', 'month', 999, 0, 500);
    raise exception 'FAIL: amount other than price - credit stored';
  exception when check_violation then raise notice 'ok: amount must be price - credit'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'ultra', 'month', 19999, 500, null, 19499);
    raise exception 'FAIL: credit without credit_from_plan stored';
  exception when check_violation then raise notice 'ok: credit needs credit_from_plan'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'ultra', 'month', 19999, 0, 'pro', 19999);
    raise exception 'FAIL: credit_from_plan without credit stored';
  exception when check_violation then raise notice 'ok: credit_from_plan needs credit'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, credit_cents, credit_from_plan, amount_cents) values (u, 'pro', 'month', 999, 950, 'basic', 49);
    raise exception 'FAIL: amount under $1 stored';
  exception when check_violation then raise notice 'ok: amount at least $1 (or the price)'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, currency) values (u, 'pro', 'month', 999, 999, 'KHR');
    raise exception 'FAIL: non-USD payment stored';
  exception when check_violation then raise notice 'ok: USD only'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, review_reason) values (u, 'pro', 'month', 999, 999, 'oops');
    raise exception 'FAIL: unknown review_reason stored';
  exception when check_violation then raise notice 'ok: review_reason is one of the known ones'; end;
end $$;
-- The Edge Function's reasons are accepted.
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, status, review_reason)
values (:'u11', 'pro', 'month', 999, 999, 'paid', 'mismatch'), (:'u11', 'pro', 'month', 999, 999, 'paid', 'gave_up');
select pg_temp.expect((select count(*) = 2 from public.payments where user_id = :'u11' and review_reason in ('mismatch', 'gave_up')), 'mismatch and gave_up are review reasons');

-- Paid is final.
do $$ begin
  begin update public.payments set status = 'failed' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'FAIL: a paid payment changed status';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok: a paid payment stays paid';
  end;
end $$;
update public.payments set status = 'paid' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.expect(true, 'paid -> paid is allowed');

-- apply_payment locks the subscription row before it reads the current plan.
select pg_temp.expect((select strpos(d, 'pg_advisory_xact_lock') > 0
    and strpos(d, 'pg_advisory_xact_lock') < strpos(d, 'from public.subscriptions where user_id = v_pay.user_id for update')
    and strpos(d, 'from public.subscriptions where user_id = v_pay.user_id for update') < strpos(d, 'v_key := public.user_plan_key')
  from pg_get_functiondef('public.apply_payment(uuid)'::regprocedure) d), 'subscription locked before the plan is read');

-- Unknown payment.
do $$ begin
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-0000000000ff'); raise exception 'FAIL: unknown payment applied';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: unknown payment refused'; end;
end $$;

-- The sweep's event queue: due rows oldest first, leased so a second claim skips them; attempts untouched.
insert into public.payment_events (cutluy_id, event, next_attempt_at, processed_at, attempts) values
  ('e1', 'payment.completed', now() - interval '10 minutes', null, 2),
  ('e2', 'payment.completed', now() - interval '5 minutes', null, 0),
  ('e3', 'payment.completed', now() - interval '20 minutes', now(), 1),
  ('e4', 'payment.completed', now() + interval '1 hour', null, 0);
select pg_temp.expect((select array_agg(cutluy_id) = '{e1}' from public.claim_payment_events(1, 120)), 'claim takes the oldest due event first');
select pg_temp.expect((select array_agg(cutluy_id) = '{e2}' from public.claim_payment_events(10, 120)), 'a claimed event is not claimed again; processed and future ones never');
select pg_temp.expect((select count(*) = 0 from public.claim_payment_events(10, 120)), 'nothing left to claim');
select pg_temp.expect((select bool_and(pg_temp.near(next_attempt_at, now() + interval '120 seconds', 5)) and sum(attempts) = 2
  from public.payment_events where cutluy_id in ('e1', 'e2')), 'claim leases for p_lease_seconds and leaves attempts alone');
insert into public.payment_events (cutluy_id, event, next_attempt_at) values ('e5', 'payment.completed', now() - interval '1 minute');
select pg_temp.expect((select array_agg(cutluy_id) = '{e5}' from public.claim_payment_events(10, 0))
  and (select count(*) = 0 from public.claim_payment_events(10, 0)), 'a lease of 0 still leases (at least 1 second)');
select pg_temp.expect((select pg_temp.near(next_attempt_at, now() + interval '1 hour') from public.payment_events where cutluy_id = 'e4')
  and (select next_attempt_at < now() - interval '19 minutes' from public.payment_events where cutluy_id = 'e3'), 'unclaimed events are untouched');

-- The sweep's payment queue: open QRs 2 minutes to 24 hours old, expired/failed under an hour, least recently checked first.
insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents, cutluy_id, status, created_at, updated_at, applied_at, review_reason) values
  (:'u11', 'pro', 'month', 999, 999, 'o1',  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o2',  'scanned', now() - interval '1 hour', now() - interval '5 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o3',  'pending', now() - interval '1 minute', now() - interval '1 minute', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o4',  'pending', now() - interval '25 hours', now() - interval '25 hours', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o5',  'expired', now() - interval '30 minutes', now() - interval '30 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o6',  'expired', now() - interval '2 hours', now() - interval '2 hours', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o7',  'failed', now() - interval '20 minutes', now() - interval '20 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o8',  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, 'mismatch'),
  (:'u11', 'pro', 'month', 999, 999, 'o9',  'pending', now() - interval '10 minutes', now() - interval '10 seconds', null, null),
  (:'u11', 'pro', 'month', 999, 999, null,  'pending', now() - interval '10 minutes', now() - interval '10 minutes', null, null),
  (:'u11', 'pro', 'month', 999, 999, 'o11', 'pending', now() - interval '10 minutes', now() - interval '10 minutes', now(), null),
  (:'u11', 'pro', 'month', 999, 999, 'o12', 'paid', now() - interval '10 minutes', now() - interval '10 minutes', null, null);
select pg_temp.expect((select array_agg(cutluy_id) = '{o5}' from public.claim_open_payments(1, 60)), 'claim takes the least recently checked payment first');
select pg_temp.expect((select array_agg(cutluy_id order by cutluy_id) = '{o1,o2,o7}' from public.claim_open_payments(100, 60)),
  'open 2m-24h, expired/failed under 1h; not too new, too old, under review, recently checked, without a CutLuy id, applied or paid');
select pg_temp.expect((select count(*) = 0 from public.claim_open_payments(100, 60)), 'a claimed payment waits p_min_gap_seconds');
select pg_temp.expect((select count(*) = 4 and bool_and(pg_temp.near(updated_at, now(), 5))
  from public.payments where cutluy_id in ('o1', 'o2', 'o5', 'o7')), 'claim marks updated_at');
select pg_temp.expect((select count(*) = 8 and bool_and(updated_at < now() - interval '5 seconds')
  from public.payments where user_id = :'u11' and created_at < now() - interval '30 seconds'
   and cutluy_id is distinct from 'o1' and cutluy_id is distinct from 'o2'
   and cutluy_id is distinct from 'o5' and cutluy_id is distinct from 'o7'), 'unclaimed payments are untouched');
-- A gap of 0 still waits at least 1 second: the four just claimed stay out; o9 (checked 10 seconds ago) comes in.
select pg_temp.expect((select array_agg(cutluy_id) = '{o9}' from public.claim_open_payments(100, 0)), 'a gap of 0 still waits (at least 1 second)');

select pg_temp.expect((select indexdef like '%(updated_at) WHERE ((applied_at IS NULL) AND (review_reason IS NULL) AND (cutluy_id IS NOT NULL))'
  from pg_indexes where schemaname = 'public' and indexname = 'payments_open_claim_idx'), 'partial index for the payment queue');

-- A payment the Edge Function flagged (gave_up / mismatch) is never applied afterwards.
insert into public.payments (id, user_id, plan_key, interval, price_cents, amount_cents, cutluy_id, status, review_reason)
values ('aaaaaaaa-0000-0000-0000-000000000050', :'u11', 'pro', 'month', 999, 999, 'c50', 'scanned', 'gave_up');
select pg_temp.expect(public.apply_payment('aaaaaaaa-0000-0000-0000-000000000050') is null, 'flagged payment: apply returns null');
select pg_temp.expect((select status = 'scanned' and applied_at is null and paid_at is null and period_start is null and period_end is null
    and review_reason = 'gave_up'
  from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000050'), 'flagged payment is left as it is');
select pg_temp.expect(not exists (select 1 from public.subscriptions where user_id = :'u11'), 'flagged payment does not touch subscriptions');

-- Events: one row per (payment, event).
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}');
insert into public.payment_events (cutluy_id, event, body) values ('c1', 'payment.completed', '{}') on conflict (cutluy_id, event) do nothing;
select pg_temp.expect((select count(*) from public.payment_events where cutluy_id = 'c1') = 1, 'duplicate event stored once');

reset role;

-- ── A signed-in user ───────────────────────────────────────────────────────
set role authenticated;
select set_config('request.jwt.claim.sub', :'u2', false);
select pg_temp.expect((select count(*) from public.payments) = 2, 'user sees only their own payments');
select pg_temp.expect((select count(*) = 1 from public.payments
  where id = 'aaaaaaaa-0000-0000-0000-000000000005' and plan_key = 'pro' and interval = 'year' and price_cents = 30000
    and credit_cents = 0 and amount_cents = 30000 and status = 'paid' and period_end is not null and review_reason is null
    and created_at is not null), 'user reads the web app columns of their own payment');
select pg_temp.expect((select count(*) = 0 from public.payments where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'user cannot see another user''s payment');
do $$ begin
  begin perform cutluy_id from public.payments; raise exception 'FAIL: user read cutluy_id';
  exception when insufficient_privilege then raise notice 'ok: user cannot read cutluy_id'; end;
  begin perform qr_string from public.payments; raise exception 'FAIL: user read qr_string';
  exception when insufficient_privilege then raise notice 'ok: user cannot read qr_string'; end;
  begin perform user_id from public.payments; raise exception 'FAIL: user read user_id';
  exception when insufficient_privilege then raise notice 'ok: user cannot read user_id'; end;
  begin perform * from public.payments; raise exception 'FAIL: user read every column';
  exception when insufficient_privilege then raise notice 'ok: user cannot select *'; end;
end $$;
do $$ begin
  begin perform public.billing_quote('00000000-0000-0000-0000-000000000002', 'pro', 'month'); raise exception 'FAIL: user called billing_quote';
  exception when insufficient_privilege then raise notice 'ok: billing_quote not callable'; end;
  begin perform public._billing_unused_cents('00000000-0000-0000-0000-000000000002', 'pro'); raise exception 'FAIL: user called _billing_unused_cents';
  exception when insufficient_privilege then raise notice 'ok: _billing_unused_cents not callable'; end;
  begin perform public.apply_payment('aaaaaaaa-0000-0000-0000-000000000006'); raise exception 'FAIL: user called apply_payment';
  exception when insufficient_privilege then raise notice 'ok: apply_payment not callable'; end;
  begin perform public.claim_payment_events(10, 120); raise exception 'FAIL: user called claim_payment_events';
  exception when insufficient_privilege then raise notice 'ok: claim_payment_events not callable'; end;
  begin perform public.claim_open_payments(10, 60); raise exception 'FAIL: user called claim_open_payments';
  exception when insufficient_privilege then raise notice 'ok: claim_open_payments not callable'; end;
  begin insert into public.payments (user_id, plan_key, interval, price_cents, amount_cents) values ('00000000-0000-0000-0000-000000000002', 'ultra', 'year', 1, 1); raise exception 'FAIL: user inserted a payment';
  exception when insufficient_privilege then raise notice 'ok: user cannot write payments'; end;
  begin update public.payments set qr_string = 'x' where user_id = '00000000-0000-0000-0000-000000000002'; raise exception 'FAIL: user updated a payment';
  exception when insufficient_privilege then raise notice 'ok: user cannot update payments'; end;
  begin perform * from public.payment_events; raise exception 'FAIL: user read payment_events';
  exception when insufficient_privilege then raise notice 'ok: payment_events hidden'; end;
  -- An explicit id, so a missing sequence grant cannot be what stops the insert.
  begin insert into public.payment_events (id, cutluy_id, event) values (999999, 'forged', 'payment.completed'); raise exception 'FAIL: user inserted a payment event';
  exception when insufficient_privilege then raise notice 'ok: user cannot write payment_events'; end;
  begin perform nextval('public.payment_events_id_seq'); raise exception 'FAIL: user used the payment_events sequence';
  exception when insufficient_privilege then raise notice 'ok: user cannot use the payment_events sequence'; end;
end $$;
reset role;

-- ── A visitor who is not signed in ─────────────────────────────────────────
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin
    if exists (select 1 from public.payments) then raise exception 'FAIL: anon sees payments'; end if;
    raise notice 'ok: anon sees no payments';
  exception when insufficient_privilege then raise notice 'ok: anon sees no payments'; end;
  begin perform nextval('public.payment_events_id_seq'); raise exception 'FAIL: anon used the payment_events sequence';
  exception when insufficient_privilege then raise notice 'ok: anon cannot use the payment_events sequence'; end;
  begin perform public.claim_payment_events(10, 120); raise exception 'FAIL: anon called claim_payment_events';
  exception when insufficient_privilege then raise notice 'ok: anon cannot call claim_payment_events'; end;
  begin perform public.claim_open_payments(10, 60); raise exception 'FAIL: anon called claim_open_payments';
  exception when insufficient_privilege then raise notice 'ok: anon cannot call claim_open_payments'; end;
end $$;
reset role;

select 'payments checks passed' as result;
```

- [ ] **Step 2: Run the harness to see it fail**

Run: `sh backend/migrations/tests/payments/run.sh`
Expected: FAIL: `psql: … 2026-12-26_payments.sql: No such file or directory`.

- [ ] **Step 3: Write the migration**

`backend/migrations/2026-12-26_payments.sql`:

```sql
-- Finhub Desk — paying for plans with CutLuy (KHQR). Spec: docs/specs/2026-12-20-tier-payments-cutluy.md.
-- Re-runnable. Test: sh backend/migrations/tests/payments/run.sh
-- Needs 2026-12-17_tiers.sql (plans, subscriptions, user_plan_key) and 2026-12-19_plans_yearly_prices.sql.

begin;

set local lock_timeout = '5s';

-- ── One row per QR we create ───────────────────────────────────────────────
-- id is our order id: CutLuy's reference_id and idempotency_key. amount = price - credit (what the QR asks for).
-- period_start/period_end: what this payment bought (never rewritten). ended_at/ended_by: a plan switch cut it short.
-- review_reason: paid but not applied (no period); review/refund by hand. lower_plan, stale_credit, no_end_date are
-- set by apply_payment; mismatch and gave_up by the Edge Function (CutLuy said paid, but we could not apply it).
create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users on delete cascade,
  plan_key      text not null references public.plans (key),
  interval      text not null check (interval in ('month', 'year')),
  price_cents   integer not null check (price_cents >= 0),
  credit_cents  integer not null default 0 check (credit_cents >= 0),
  amount_cents  integer not null check (amount_cents >= 1),
  credit_from_plan text references public.plans (key),
  currency      text not null default 'USD',
  cutluy_id     text unique,
  status        text not null default 'pending' check (status in ('pending', 'scanned', 'paid', 'expired', 'failed')),
  qr_string     text,
  checkout_url  text,
  period_start  timestamptz,
  period_end    timestamptz,
  bonus_seconds bigint not null default 0,
  ended_at      timestamptz,
  ended_by      uuid references public.payments (id) on delete set null,
  review_reason text,
  paid_at       timestamptz,
  applied_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.payments add column if not exists credit_from_plan text references public.plans (key);
alter table public.payments add column if not exists bonus_seconds bigint not null default 0;
alter table public.payments add column if not exists ended_at timestamptz;
alter table public.payments add column if not exists ended_by uuid references public.payments (id) on delete set null;
alter table public.payments add column if not exists review_reason text;
create index if not exists payments_user_created_idx on public.payments (user_id, created_at desc);
create index if not exists payments_open_claim_idx on public.payments (updated_at)
  where applied_at is null and review_reason is null and cutluy_id is not null;

-- Money rules the rows must keep, whoever writes them.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payments_amount_is_price_minus_credit') then
    alter table public.payments add constraint payments_amount_is_price_minus_credit
      check (amount_cents = price_cents - credit_cents);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_amount_floor') then
    alter table public.payments add constraint payments_amount_floor
      check (amount_cents >= least(price_cents, 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_credit_has_plan') then
    alter table public.payments add constraint payments_credit_has_plan
      check ((credit_cents = 0) = (credit_from_plan is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_currency_usd') then
    alter table public.payments add constraint payments_currency_usd check (currency = 'USD');
  end if;
end $$;
-- Dropped and added every run, so a new reason only needs a new list here.
alter table public.payments drop constraint if exists payments_review_reason_check;
alter table public.payments add constraint payments_review_reason_check
  check (review_reason is null or review_reason in ('lower_plan', 'stale_credit', 'no_end_date', 'mismatch', 'gave_up'));

-- Paid is final: once a payment is paid its status never changes again.
create or replace function public._payments_paid_is_final()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'paid' and new.status is distinct from 'paid' then
    raise exception 'Payment % is paid; its status cannot change to %', old.id, new.status;
  end if;
  return new;
end;
$$;
revoke all on function public._payments_paid_is_final() from public, anon, authenticated;
drop trigger if exists payments_paid_is_final on public.payments;
create trigger payments_paid_is_final before update of status on public.payments
  for each row execute function public._payments_paid_is_final();

alter table public.payments enable row level security;
drop policy if exists "Users read own payments" on public.payments;
create policy "Users read own payments" on public.payments for select using (auth.uid() = user_id);
revoke all on public.payments from anon, authenticated;
-- Users read only the columns the web app shows (src/api/billing.js PAYMENT_COLUMNS), not CutLuy ids or QR data.
revoke select on public.payments from authenticated;
grant select (id, plan_key, interval, price_cents, credit_cents, amount_cents, status, period_end, review_reason, created_at)
  on public.payments to authenticated;
grant all on public.payments to service_role;

-- ── One row per webhook delivery; a repeat delivery is a no-op ─────────────
create table if not exists public.payment_events (
  id               bigserial primary key,
  cutluy_id        text not null,
  event            text not null,
  body             jsonb not null default '{}'::jsonb,
  received_at      timestamptz not null default now(),
  processed_at     timestamptz,
  attempts         integer not null default 0,
  next_attempt_at  timestamptz not null default now(),
  last_error       text,
  unique (cutluy_id, event)
);
create index if not exists payment_events_due_idx on public.payment_events (next_attempt_at) where processed_at is null;

alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;
grant all on public.payment_events to service_role;
revoke all on sequence public.payment_events_id_seq from anon, authenticated;
grant usage, select on sequence public.payment_events_id_seq to service_role;

-- ── The sweep's work queues (Edge Function, service role) ──────────────────
-- Due webhook events, oldest first. Claiming leases them (next_attempt_at moves p_lease_seconds ahead, at least 1) so a
-- concurrent sweep skips them; attempts is left to the caller, which counts it when it records the outcome.
create or replace function public.claim_payment_events(p_limit int, p_lease_seconds int)
returns setof public.payment_events
language sql
volatile
security definer
set search_path = public
as $$
  with due as (
    select id
      from public.payment_events
     where processed_at is null
       and next_attempt_at <= now()
     order by next_attempt_at, id
     limit p_limit
     for update skip locked
  )
  update public.payment_events e
     set next_attempt_at = now() + make_interval(secs => greatest(p_lease_seconds, 1))
    from due
   where e.id = due.id
  returning e.*
$$;
revoke all on function public.claim_payment_events(int, int) from public, anon, authenticated;
grant execute on function public.claim_payment_events(int, int) to service_role;

-- Payments to re-check with CutLuy, least recently checked first: open QRs from 2 minutes to 24 hours old, and
-- expired/failed ones under an hour old (a late payment), not applied, not under review, not checked in the last
-- p_min_gap_seconds (at least 1). Claiming sets updated_at = now(), which is also the "last checked" mark.
create or replace function public.claim_open_payments(p_limit int, p_min_gap_seconds int)
returns setof public.payments
language sql
volatile
security definer
set search_path = public
as $$
  with due as (
    select id
      from public.payments
     where cutluy_id is not null
       and applied_at is null
       and review_reason is null
       and updated_at <= now() - make_interval(secs => greatest(p_min_gap_seconds, 1))
       and ((status in ('pending', 'scanned')
             and created_at between now() - interval '24 hours' and now() - interval '2 minutes')
         or (status in ('expired', 'failed') and created_at > now() - interval '1 hour'))
     order by updated_at, id
     limit p_limit
     for update skip locked
  )
  update public.payments p
     set updated_at = now()
    from due
   where p.id = due.id
  returning p.*
$$;
revoke all on function public.claim_open_payments(int, int) from public, anon, authenticated;
grant execute on function public.claim_open_payments(int, int) to service_role;

-- ── Unused value of a user's paid periods of one plan (internal) ───────────
-- For each running paid period of p_plan: amount_cents x the unused share of its length, summed, rounded down.
-- A period runs until coalesce(ended_at, period_end). Hand-set (non-cutluy) subscriptions are worth nothing.
create or replace function public._billing_unused_cents(p_user uuid, p_plan text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not exists (select 1 from public.subscriptions s where s.user_id = p_user and s.provider = 'cutluy') then 0::bigint
    else (
      select coalesce(floor(sum(
               p.amount_cents::numeric
               * extract(epoch from (coalesce(p.ended_at, p.period_end) - greatest(p.period_start, now())))
               / nullif(extract(epoch from (p.period_end - p.period_start)), 0))), 0)::bigint
        from public.payments p
       where p.user_id = p_user
         and p.plan_key = p_plan
         and p.status = 'paid'
         and p.applied_at is not null
         and p.period_start is not null
         and coalesce(p.ended_at, p.period_end) > now())
  end
$$;
revoke all on function public._billing_unused_cents(uuid, text) from public, anon, authenticated;
grant execute on function public._billing_unused_cents(uuid, text) to service_role;

-- ── What a plan costs this user right now ──────────────────────────────────
-- Same plan: renewal, full price. Higher plan: the unused value of the current plan comes off, up to price - $1;
-- whatever is left over (bonus_cents) is added as extra time when the payment is applied.
-- Lower plan while a higher one runs: refused. A paid plan with no end date (hand-set): nothing can be bought.
-- At least $1 is charged (or the whole price, under $1).
create or replace function public.billing_quote(p_user uuid, p_plan text, p_interval text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_target  public.plans;
  v_key     text := public.user_plan_key(p_user);
  v_current public.plans;
  v_sub     public.subscriptions;
  v_price   integer;
  v_unused  bigint := 0;
  v_credit  integer;
  v_amount  integer;
begin
  if p_interval is null or p_interval not in ('month', 'year') then
    return jsonb_build_object('ok', false, 'reason', 'bad_interval');
  end if;
  select * into v_target from public.plans where key = p_plan;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;
  v_price := case when p_interval = 'year'
    then coalesce(v_target.yearly_price_cents, v_target.price_cents * 10)
    else v_target.price_cents end;
  if coalesce(v_price, 0) <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'free_plan');
  end if;

  select * into v_current from public.plans where key = v_key;
  select * into v_sub from public.subscriptions where user_id = p_user;

  if v_key <> 'basic' and v_sub.current_period_end is null then
    return jsonb_build_object('ok', false, 'reason', 'no_end_date', 'current_plan', v_key);
  end if;
  if v_target.sort_order < v_current.sort_order then
    return jsonb_build_object('ok', false, 'reason', 'downgrade',
      'current_plan', v_key, 'current_period_end', v_sub.current_period_end);
  end if;

  if v_target.sort_order > v_current.sort_order and v_key <> 'basic' then
    v_unused := public._billing_unused_cents(p_user, v_key);
  end if;

  v_amount := greatest(v_price - v_unused, least(v_price, 100));
  v_credit := v_price - v_amount;
  return jsonb_build_object('ok', true, 'price_cents', v_price, 'credit_cents', v_credit,
    'amount_cents', v_amount, 'bonus_cents', greatest(v_unused - v_credit, 0), 'current_plan', v_key);
end;
$$;
revoke all on function public.billing_quote(uuid, text, text) from public, anon, authenticated;
grant execute on function public.billing_quote(uuid, text, text) to service_role;

-- ── Switch a paid plan on (exactly once) ───────────────────────────────────
-- Same plan still running: the new period starts where the current one ends. Otherwise it starts now.
-- Switching plans (also from Basic after a lapse or an admin change) ends every other still-running period
-- (ended_at = now(), ended_by = this payment; period_start/period_end stay as bought), so that time is never
-- credited later. Unused value of the old plan beyond this payment's credit (a renewal paid after the quote, or
-- value over the credit cap) is not lost: it lengthens the new period at the new plan's rate (bonus_seconds).
-- A payment the Edge Function already flagged for review (review_reason set, e.g. mismatch or gave_up) is left
-- exactly as it is: returns null, changes nothing.
-- Returns null for "paid but not applied; review/refund by hand", recorded as paid with no period and a
-- review_reason: lower_plan (paid while a higher plan runs, a QR made before an upgrade), stale_credit (the plan
-- changed since the discounted QR was made), no_end_date (the current plan is a paid plan with no end date, set
-- by hand: a period would shorten it or replace it).
create or replace function public.apply_payment(p_order uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay     public.payments;
  v_sub     public.subscriptions;
  v_key     text;
  v_rank    integer;
  v_cur     integer;
  v_start   timestamptz;
  v_end     timestamptz;
  v_reason  text;
  v_excess  bigint := 0;
  v_bonus   bigint := 0;
begin
  select * into v_pay from public.payments where id = p_order for update;
  if not found then
    raise exception 'Unknown payment';
  end if;
  if v_pay.applied_at is not null then
    return v_pay.period_end;
  end if;
  if v_pay.review_reason is not null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('apply_payment:' || v_pay.user_id::text, 0));
  select * into v_sub from public.subscriptions where user_id = v_pay.user_id for update;
  v_key := public.user_plan_key(v_pay.user_id);
  select sort_order into v_rank from public.plans where key = v_pay.plan_key;
  select sort_order into v_cur from public.plans where key = v_key;

  if v_pay.credit_cents > 0 and v_pay.credit_from_plan is distinct from v_key then
    v_reason := 'stale_credit';
  elsif v_rank < v_cur then
    v_reason := 'lower_plan';
  elsif v_key <> 'basic' and v_sub.current_period_end is null then
    v_reason := 'no_end_date';
  end if;
  if v_reason is not null then
    update public.payments
       set status = 'paid', paid_at = coalesce(paid_at, now()), applied_at = now(), review_reason = v_reason,
           updated_at = now()
     where id = p_order;
    return null;
  end if;

  if v_key = v_pay.plan_key and v_sub.current_period_end > now() then
    v_start := v_sub.current_period_end;
  else
    v_start := now();
  end if;
  v_end := v_start + case v_pay.interval when 'year' then interval '1 year' else interval '1 month' end;

  if v_key <> v_pay.plan_key then
    v_excess := greatest(public._billing_unused_cents(v_pay.user_id, v_key) - v_pay.credit_cents, 0);
    if v_excess > 0 and v_pay.price_cents > 0 then
      v_bonus := floor(extract(epoch from (v_end - v_start)) * v_excess / v_pay.price_cents)::bigint;
      v_end := v_end + make_interval(secs => v_bonus);
    end if;
    update public.payments
       set ended_at = now(), ended_by = p_order, updated_at = now()
     where user_id = v_pay.user_id and id <> p_order and applied_at is not null
       and ended_at is null and period_end > now();
  end if;

  insert into public.subscriptions (user_id, plan_key, status, provider, provider_ref, current_period_end, updated_by)
  values (v_pay.user_id, v_pay.plan_key, 'active', 'cutluy', v_pay.cutluy_id, v_end, null)
  on conflict (user_id) do update
    set plan_key = excluded.plan_key,
        status = 'active',
        provider = 'cutluy',
        provider_ref = excluded.provider_ref,
        current_period_end = excluded.current_period_end,
        updated_by = null,
        updated_at = now();

  update public.payments
     set status = 'paid', paid_at = coalesce(paid_at, now()), applied_at = now(),
         period_start = v_start, period_end = v_end, bonus_seconds = v_bonus, updated_at = now()
   where id = p_order;
  return v_end;
end;
$$;
revoke all on function public.apply_payment(uuid) from public, anon, authenticated;
grant execute on function public.apply_payment(uuid) to service_role;

commit;
```

- [ ] **Step 4: Run the harness**

Run: `sh backend/migrations/tests/payments/run.sh` and `sh backend/migrations/tests/tiers/run.sh`
Expected: every line `NOTICE: ok: …`, ending with `payments checks passed` (tiers: `ALL CHECKS PASSED`). Fix the migration (not the checks) until it
passes. If a check is wrong about the spec, stop and report it.

- [ ] **Step 5: Commit**

```bash
git add backend/migrations/2026-12-26_payments.sql backend/migrations/tests/payments/run.sh \
  backend/migrations/tests/payments/stubs.sql backend/migrations/tests/payments/checks.sql
git commit -m "Payments: tables, billing_quote and apply_payment (CutLuy KHQR)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- backend/migrations/2026-12-26_payments.sql backend/migrations/tests/payments \
  backend/migrations/tests/tiers/stubs.sql
```

---

### Task 2: Webhook signatures

**Files:**
- Create: `supabase/functions/_shared/billing/signature.js`
- Test: `supabase/functions/_shared/billing/signature.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TOLERANCE_SECONDS, hmacSha256Hex, parseSignatureHeader, timingSafeEqualText, verifySignature } from './signature.js';

const SECRET = 'whsec_test';
const BODY = '{"event":"payment.completed","data":{"id":"PU1"}}';
const NOW = 1_800_000_000;
const sign = (t, body = BODY, secret = SECRET) => createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
const header = (t, ...sigs) => [`t=${t}`, ...sigs.map((s) => `v1=${s}`)].join(',');

describe('parseSignatureHeader', () => {
  it('reads t and every v1', () => {
    const a = 'a'.repeat(64);
    const b = 'B'.repeat(64);
    expect(parseSignatureHeader(`t=123, v1=${a},v1=${b}`)).toEqual({ t: 123, v1: [a, 'b'.repeat(64)] });
  });
  it('ignores junk', () => {
    expect(parseSignatureHeader('t=abc,v1=xyz,foo')).toEqual({ t: null, v1: [] });
    expect(parseSignatureHeader(null)).toEqual({ t: null, v1: [] });
  });
});

describe('hmacSha256Hex', () => {
  it('matches node crypto', async () => {
    expect(await hmacSha256Hex(SECRET, `1.${BODY}`)).toBe(sign(1));
  });
});

describe('timingSafeEqualText', () => {
  it('compares', () => {
    expect(timingSafeEqualText('abc', 'abc')).toBe(true);
    expect(timingSafeEqualText('abc', 'abd')).toBe(false);
    expect(timingSafeEqualText('abc', 'abcd')).toBe(false);
  });
});

describe('verifySignature', () => {
  const verify = (h, body = BODY, opts = {}) => verifySignature({ header: h, rawBody: body, secret: SECRET, nowSeconds: NOW, ...opts });

  it('accepts a good signature', async () => {
    expect(await verify(header(NOW, sign(NOW)))).toEqual({ ok: true, t: NOW });
  });
  it('accepts when any v1 matches', async () => {
    expect((await verify(header(NOW, 'f'.repeat(64), sign(NOW)))).ok).toBe(true);
  });
  it('rejects a changed body', async () => {
    expect(await verify(header(NOW, sign(NOW)), BODY.replace('PU1', 'PU2'))).toEqual({ ok: false, reason: 'mismatch' });
  });
  it('rejects re-serialised JSON (bytes differ)', async () => {
    const reserialised = JSON.stringify(JSON.parse(BODY), null, 1);
    expect((await verify(header(NOW, sign(NOW)), reserialised)).ok).toBe(false);
  });
  it('rejects the wrong secret', async () => {
    expect(await verify(header(NOW, sign(NOW, BODY, 'other')))).toEqual({ ok: false, reason: 'mismatch' });
  });
  it('rejects old and future timestamps', async () => {
    const old = NOW - TOLERANCE_SECONDS - 1;
    const future = NOW + TOLERANCE_SECONDS + 1;
    expect(await verify(header(old, sign(old)))).toEqual({ ok: false, reason: 'stale' });
    expect(await verify(header(future, sign(future)))).toEqual({ ok: false, reason: 'stale' });
    const edge = NOW - TOLERANCE_SECONDS;
    expect((await verify(header(edge, sign(edge)))).ok).toBe(true);
  });
  it('rejects a missing or malformed header', async () => {
    expect(await verify(null)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verify(`t=${NOW}`)).toEqual({ ok: false, reason: 'malformed' });
  });
  it('refuses everything without a secret', async () => {
    expect(await verify(header(NOW, sign(NOW)), BODY, { secret: '' })).toEqual({ ok: false, reason: 'no_secret' });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/signature.test.js`
Expected: FAIL: `Failed to resolve import "./signature.js"`.

- [ ] **Step 3: Write `signature.js`**

```js
/**
 * CutLuy webhook signatures. Every delivery carries `X-CutLuy-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>`,
 * the HMAC of `${t}.${rawBody}` with the endpoint secret. Verify the raw body before parsing it: parsed and
 * re-serialised JSON has different bytes and never matches.
 */
export const TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

export function parseSignatureHeader(header) {
  const out = { t: null, v1: [] };
  for (const part of String(header ?? '').split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === 't' && /^\d{1,12}$/.test(value)) out.t = Number(value);
    else if (key === 'v1' && /^[0-9a-f]{64}$/i.test(value)) out.v1.push(value.toLowerCase());
  }
  return out;
}

export async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant time for equal lengths (64 hex characters here); different lengths are simply unequal. */
export function timingSafeEqualText(a, b) {
  const x = String(a);
  const y = String(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** `{ ok: true, t }` or `{ ok: false, reason }` with reason no_secret | malformed | stale | mismatch. */
export async function verifySignature({ header, rawBody, secret, nowSeconds }) {
  if (!secret) return { ok: false, reason: 'no_secret' };
  const { t, v1 } = parseSignatureHeader(header);
  if (t === null || v1.length === 0) return { ok: false, reason: 'malformed' };
  if (Math.abs(nowSeconds - t) > TOLERANCE_SECONDS) return { ok: false, reason: 'stale' };
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  // Compare every candidate, so the time taken does not depend on which one matched.
  let match = false;
  for (const candidate of v1) match = timingSafeEqualText(candidate, expected) || match;
  return match ? { ok: true, t } : { ok: false, reason: 'mismatch' };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing/signature.test.js`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/billing/signature.js supabase/functions/_shared/billing/signature.test.js
git commit -m "Billing: verify CutLuy webhook signatures over the raw body

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/signature.js supabase/functions/_shared/billing/signature.test.js
```

---

### Task 3: CutLuy API client

**Files:**
- Create: `supabase/functions/_shared/billing/cutluy.js`
- Test: `supabase/functions/_shared/billing/cutluy.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, expect, it, vi } from 'vitest';
import { CutluyError, checkoutFailure, createCutluyClient, parseRetryAfter, sameAmount, toAmount } from './cutluy.js';

function reply(status, body, headers = {}) {
  return { ok: status >= 200 && status < 300, status, headers: new Headers(headers), json: async () => body };
}

describe('helpers', () => {
  it('turns cents into a CutLuy amount and back', () => {
    expect(toAmount(1499)).toBe(14.99);
    expect(toAmount(100)).toBe(1);
    expect(sameAmount('14.99', 1499)).toBe(true);
    expect(sameAmount(14.99, 1499)).toBe(true);
    expect(sameAmount('14.98', 1499)).toBe(false);
    expect(sameAmount('abc', 1499)).toBe(false);
  });
  it('reads Retry-After as seconds or a date', () => {
    expect(parseRetryAfter('7')).toBe(7);
    expect(parseRetryAfter('0')).toBe(1);
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:30 GMT', Date.parse('Wed, 21 Oct 2026 07:28:00 GMT'))).toBe(30);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('soon')).toBeNull();
  });
});

describe('createCutluyClient', () => {
  it('creates a payment with the key, amount and idempotency key', async () => {
    const fetchImpl = vi.fn(async () => reply(201, { id: 'PU1', status: 'pending', amount: '14.99', currency: 'USD', checkout_url: 'https://cutluy.com/pay/PU1', qr_string: '000201' }));
    const client = createCutluyClient({ apiKey: 'ck_live_x', fetchImpl });
    const out = await client.createPayment({ amountCents: 1499, referenceId: 'o1', idempotencyKey: 'o1', metadata: { plan: 'pro' } });
    expect(out.id).toBe('PU1');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://cutluy.com/v1/payments');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer ck_live_x');
    expect(JSON.parse(init.body)).toEqual({ amount: 14.99, reference_id: 'o1', idempotency_key: 'o1', metadata: { plan: 'pro' } });
  });

  it('reads a payment', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { id: 'PU 1', status: 'paid' }));
    await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU 1');
    expect(fetchImpl.mock.calls[0][0]).toBe('https://cutluy.com/v1/payments/PU%201');
    expect(fetchImpl.mock.calls[0][1].method).toBe('GET');
  });

  it.each([
    [402, 'quota_exceeded'],
    [401, 'unauthorized'],
    [403, 'account_suspended'],
  ])('throws CutluyError for %s', async (status, code) => {
    const fetchImpl = vi.fn(async () => reply(status, { error: code, message: 'no' }));
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err).toBeInstanceOf(CutluyError);
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
  });

  it('keeps Retry-After on 429', async () => {
    const fetchImpl = vi.fn(async () => reply(429, { error: 'rate_limited' }, { 'Retry-After': '12' }));
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('rate_limited');
    expect(err.retryAfter).toBe(12);
  });

  it('turns a network failure into CutluyError', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const err = await createCutluyClient({ apiKey: 'k', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('network');
    expect(err.status).toBe(0);
  });

  it('refuses to call without a key', async () => {
    const fetchImpl = vi.fn();
    const err = await createCutluyClient({ apiKey: '', fetchImpl }).getPayment('PU1').catch((e) => e);
    expect(err.code).toBe('not_configured');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('checkoutFailure', () => {
  it('pauses payments on quota, auth and suspension, never leaking the message', () => {
    for (const status of [402, 401, 403]) {
      expect(checkoutFailure(new CutluyError(status, 'x', 'secret detail'))).toEqual({ status: 503, body: { error: 'payments_paused' }, level: 'error' });
    }
    expect(checkoutFailure(new CutluyError(0, 'not_configured')).body.error).toBe('payments_paused');
  });
  it('passes Retry-After on 429', () => {
    expect(checkoutFailure(new CutluyError(429, 'rate_limited', '', 9))).toEqual({ status: 503, body: { error: 'busy', retry_after: 9 }, level: 'warn' });
    expect(checkoutFailure(new CutluyError(429, 'rate_limited')).body.retry_after).toBe(30);
  });
  it('calls anything else unreachable', () => {
    expect(checkoutFailure(new CutluyError(500, 'http_500')).body.error).toBe('provider_unreachable');
    expect(checkoutFailure(new Error('x')).body.error).toBe('provider_unreachable');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/cutluy.test.js`
Expected: FAIL: `Failed to resolve import "./cutluy.js"`.

- [ ] **Step 3: Write `cutluy.js`**

```js
/**
 * CutLuy (KHQR payments) API client. Errors come back as `{ error, message }`; creates are limited to 60 a minute
 * per key, reads to 600. The API key is sent only in the Authorization header and never logged.
 */
export const DEFAULT_BASE_URL = 'https://cutluy.com';

export class CutluyError extends Error {
  constructor(status, code, message = '', retryAfter = null) {
    super(message || code);
    this.name = 'CutluyError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/** Seconds to wait from a Retry-After header (delta-seconds or an HTTP date); null when absent or unreadable. */
export function parseRetryAfter(value, nowMs = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return Math.max(1, Number(text));
  const at = Date.parse(text);
  if (Number.isNaN(at)) return null;
  return Math.max(1, Math.ceil((at - nowMs) / 1000));
}

export const toAmount = (cents) => Number((cents / 100).toFixed(2));

export const sameAmount = (apiAmount, cents) =>
  Number.isFinite(Number(apiAmount)) && Math.round(Number(apiAmount) * 100) === cents;

export function createCutluyClient({ apiKey, baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch, timeoutMs = 10000 }) {
  async function request(method, path, body) {
    if (!apiKey) throw new CutluyError(0, 'not_configured', 'CUTLUY_API_KEY is not set');
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new CutluyError(0, 'network', err?.message || String(err));
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const retryAfter = res.status === 429 ? parseRetryAfter(res.headers.get('Retry-After')) : null;
      throw new CutluyError(res.status, data?.error || `http_${res.status}`, data?.message || '', retryAfter);
    }
    return data;
  }

  return {
    createPayment: ({ amountCents, referenceId, idempotencyKey, metadata }) =>
      request('POST', '/v1/payments', {
        amount: toAmount(amountCents),
        reference_id: referenceId,
        idempotency_key: idempotencyKey,
        metadata,
      }),
    getPayment: (id) => request('GET', `/v1/payments/${encodeURIComponent(id)}`),
  };
}

/** The checkout route's answer for a CutLuy failure, and how loudly to log it. CutLuy's message never leaks. */
export function checkoutFailure(err) {
  const status = err?.status ?? 0;
  if (status === 429) return { status: 503, body: { error: 'busy', retry_after: err.retryAfter ?? 30 }, level: 'warn' };
  if (status === 402 || status === 401 || status === 403 || err?.code === 'not_configured') {
    return { status: 503, body: { error: 'payments_paused' }, level: 'error' };
  }
  return { status: 502, body: { error: 'provider_unreachable' }, level: 'warn' };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing/cutluy.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/billing/cutluy.js supabase/functions/_shared/billing/cutluy.test.js
git commit -m "Billing: CutLuy API client with error codes and Retry-After

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/cutluy.js supabase/functions/_shared/billing/cutluy.test.js
```

---

### Task 4: Processing events, retries and the sweep

**Files:**
- Create: `supabase/functions/_shared/billing/events.js`
- Test: `supabase/functions/_shared/billing/events.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, expect, it, vi } from 'vitest';
import { CutluyError } from './cutluy.js';
import { MAX_ATTEMPTS, backoffSeconds, eventPaymentId, processEvent, runEvent, sweep } from './events.js';

const NOW = new Date('2026-12-26T10:00:00Z');
const PAYMENT = { id: 'order-1', plan_key: 'pro', amount_cents: 1499, applied_at: null };

function makeDeps(over = {}) {
  return {
    now: () => NOW,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    cutluy: { getPayment: vi.fn(async () => ({ id: 'PU1', status: 'paid', amount: '14.99', currency: 'USD', reference_id: 'order-1' })) },
    db: {
      findPaymentByCutluyId: vi.fn(async () => ({ ...PAYMENT })),
      applyPayment: vi.fn(async () => '2027-01-26T10:00:00Z'),
      setStatus: vi.fn(async () => {}),
      finishEvent: vi.fn(async () => {}),
      claimDueEvents: vi.fn(async () => []),
    },
    ...over,
  };
}
const completed = { id: 7, cutluy_id: 'PU1', event: 'payment.completed', attempts: 0 };

describe('eventPaymentId', () => {
  it('finds the payment id in the usual shapes', () => {
    expect(eventPaymentId({ data: { id: 'PU1' } })).toBe('PU1');
    expect(eventPaymentId({ data: { payment: { id: 'PU2' } } })).toBe('PU2');
    expect(eventPaymentId({ payment: { id: 'PU3' } })).toBe('PU3');
    expect(eventPaymentId({ id: 'PU4', status: 'paid' })).toBe('PU4');
    expect(eventPaymentId({ data: { id: '  ' } })).toBeNull();
    expect(eventPaymentId(null)).toBeNull();
  });
});

describe('backoffSeconds', () => {
  it('doubles from a minute up to an hour, or follows Retry-After', () => {
    expect([1, 2, 3, 4].map((n) => backoffSeconds(n))).toEqual([60, 120, 240, 480]);
    expect(backoffSeconds(20)).toBe(3600);
    expect(backoffSeconds(1, 15)).toBe(15);
  });
});

describe('processEvent: payment.completed', () => {
  it('applies the plan only after CutLuy confirms paid with the same amount', async () => {
    const deps = makeDeps();
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.cutluy.getPayment).toHaveBeenCalledWith('PU1');
    expect(deps.db.applyPayment).toHaveBeenCalledWith('order-1');
  });

  it('does nothing for a payment already applied', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue({ ...PAYMENT, applied_at: '2026-12-26T09:00:00Z' });
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.cutluy.getPayment).not.toHaveBeenCalled();
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it('waits when CutLuy does not say paid yet', async () => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue({ status: 'scanned', amount: '14.99', currency: 'USD' });
    expect(await processEvent(completed, deps)).toEqual({ done: false, error: 'not_paid_yet:scanned' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'paid', amount: '1.00', currency: 'USD', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'KHR', reference_id: 'order-1' }],
    [{ status: 'paid', amount: '14.99', currency: 'USD', reference_id: 'order-9' }],
  ])('refuses a mismatch and logs it: %j', async (remote) => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockResolvedValue(remote);
    expect(await processEvent(completed, deps)).toEqual({ done: true, error: 'mismatch' });
    expect(deps.db.applyPayment).not.toHaveBeenCalled();
    expect(deps.log.error).toHaveBeenCalled();
  });

  it('retries when the payment row is not stored yet', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue(null);
    expect(await processEvent(completed, deps)).toEqual({ done: false, error: 'unknown_payment' });
  });

  it('logs a payment the database recorded but did not apply', async () => {
    const deps = makeDeps();
    deps.db.applyPayment.mockResolvedValue(null);
    expect(await processEvent(completed, deps)).toEqual({ done: true });
    expect(deps.log.error).toHaveBeenCalledWith(expect.stringContaining('refund'), expect.any(Object));
  });
});

describe('processEvent: other events', () => {
  it('moves only pending or scanned payments, never a paid one', async () => {
    const deps = makeDeps();
    await processEvent({ ...completed, event: 'payment.scanned' }, deps);
    await processEvent({ ...completed, event: 'payment.expired' }, deps);
    await processEvent({ ...completed, event: 'payment.failed' }, deps);
    expect(deps.db.setStatus.mock.calls).toEqual([
      ['PU1', 'scanned', ['pending']],
      ['PU1', 'expired', ['pending', 'scanned']],
      ['PU1', 'failed', ['pending', 'scanned']],
    ]);
  });
});

describe('runEvent', () => {
  it('marks a done event processed', async () => {
    const deps = makeDeps();
    await runEvent(completed, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, { processed_at: NOW.toISOString(), attempts: 1, last_error: null });
  });

  it('schedules a retry with backoff, or after Retry-After on a 429', async () => {
    const deps = makeDeps();
    deps.cutluy.getPayment.mockRejectedValue(new CutluyError(429, 'rate_limited', '', 20));
    await runEvent({ ...completed, attempts: 2 }, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      attempts: 3, last_error: 'rate_limited', next_attempt_at: new Date(NOW.getTime() + 20_000).toISOString(),
    });
  });

  it('gives up loudly after the last attempt', async () => {
    const deps = makeDeps();
    deps.db.findPaymentByCutluyId.mockResolvedValue(null);
    await runEvent({ ...completed, attempts: MAX_ATTEMPTS - 1 }, deps);
    expect(deps.db.finishEvent).toHaveBeenCalledWith(7, {
      processed_at: NOW.toISOString(), attempts: MAX_ATTEMPTS, last_error: 'gave_up: unknown_payment',
    });
    expect(deps.log.error).toHaveBeenCalled();
  });
});

describe('sweep', () => {
  it('runs every claimed event', async () => {
    const deps = makeDeps();
    deps.db.claimDueEvents.mockResolvedValue([completed, { ...completed, id: 8, event: 'payment.scanned' }]);
    expect(await sweep(deps)).toEqual({ claimed: 2, done: 2 });
    expect(deps.db.claimDueEvents).toHaveBeenCalledWith(20, 120);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/events.test.js`
Expected: FAIL: `Failed to resolve import "./events.js"`.

- [ ] **Step 3: Write `events.js`**

```js
/**
 * A stored webhook event becomes database changes here. Only `payment.completed` grants a plan, and only after
 * CutLuy itself says the payment is paid, in USD, for our amount and order. Other events only move the status the
 * popup shows; a paid payment never moves back. Failures retry with backoff (or CutLuy's Retry-After) through the
 * sweep, up to MAX_ATTEMPTS
 * (with the one-hour cap, about a day of retries), then give up with an error log.
 */
import { sameAmount } from './cutluy.js';

export const EVENT_TYPES = Object.freeze(['payment.completed', 'payment.scanned', 'payment.expired', 'payment.failed']);
export const MAX_ATTEMPTS = 30;
export const LEASE_SECONDS = 120;
export const SWEEP_LIMIT = 20;

/** The CutLuy payment id in a webhook body (its exact shape is confirmed at rollout; GET confirms the rest). */
export function eventPaymentId(body) {
  const id = body?.data?.id ?? body?.data?.payment?.id ?? body?.payment?.id ?? body?.id ?? null;
  return typeof id === 'string' && id.trim() ? id.trim() : null;
}

export function backoffSeconds(attempts, retryAfter = null) {
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter;
  return Math.min(60 * 2 ** Math.max(0, attempts - 1), 3600);
}

/** `{ done: true }` when there is nothing more to do; `{ done: false, error, retryAfter? }` to try again later. */
export async function processEvent(evt, deps) {
  const { db, cutluy, log } = deps;
  switch (evt.event) {
    case 'payment.completed': {
      const payment = await db.findPaymentByCutluyId(evt.cutluy_id);
      if (!payment) return { done: false, error: 'unknown_payment' };
      if (payment.applied_at) return { done: true };
      const remote = await cutluy.getPayment(evt.cutluy_id);
      if (remote?.status !== 'paid') return { done: false, error: `not_paid_yet:${remote?.status ?? 'unknown'}` };
      const sameOrder = !remote.reference_id || remote.reference_id === payment.id;
      if (remote.currency !== 'USD' || !sameAmount(remote.amount, payment.amount_cents) || !sameOrder) {
        log.error('billing: paid payment does not match the order', {
          payment: payment.id, cutluy: evt.cutluy_id, amount: remote.amount, currency: remote.currency,
        });
        return { done: true, error: 'mismatch' };
      }
      const periodEnd = await db.applyPayment(payment.id);
      if (periodEnd === null) {
        log.error('billing: paid but not applied (a lower plan, or an upgrade credit already used); review and refund by hand', { payment: payment.id });
      } else {
        log.info('billing: plan applied', { payment: payment.id, plan: payment.plan_key, until: periodEnd });
      }
      return { done: true };
    }
    case 'payment.scanned':
      await db.setStatus(evt.cutluy_id, 'scanned', ['pending']);
      return { done: true };
    case 'payment.expired':
      await db.setStatus(evt.cutluy_id, 'expired', ['pending', 'scanned']);
      return { done: true };
    case 'payment.failed':
      await db.setStatus(evt.cutluy_id, 'failed', ['pending', 'scanned']);
      return { done: true };
    default:
      return { done: true };
  }
}

/** Process one event and record the outcome on its row (processed, or the next attempt). Never throws for a failed event. */
export async function runEvent(row, deps) {
  let outcome;
  try {
    outcome = await processEvent(row, deps);
  } catch (err) {
    outcome = { done: false, error: String(err?.code || err?.message || err), retryAfter: err?.retryAfter ?? null };
  }
  const attempts = (row.attempts ?? 0) + 1;
  const now = deps.now();
  if (outcome.done) {
    await deps.db.finishEvent(row.id, { processed_at: now.toISOString(), attempts, last_error: outcome.error ?? null });
  } else if (attempts >= MAX_ATTEMPTS) {
    deps.log.error('billing: gave up on a webhook event', { event: row.id, cutluy: row.cutluy_id, type: row.event, error: outcome.error });
    await deps.db.finishEvent(row.id, { processed_at: now.toISOString(), attempts, last_error: `gave_up: ${outcome.error}` });
  } else {
    const next = new Date(now.getTime() + backoffSeconds(attempts, outcome.retryAfter) * 1000).toISOString();
    await deps.db.finishEvent(row.id, { attempts, last_error: outcome.error, next_attempt_at: next });
  }
  return outcome;
}

/** The cron job: claim due events (each leased for LEASE_SECONDS) and run them one by one. */
export async function sweep(deps, limit = SWEEP_LIMIT) {
  const rows = await deps.db.claimDueEvents(limit, LEASE_SECONDS);
  let done = 0;
  for (const row of rows) {
    if ((await runEvent(row, deps)).done) done += 1;
  }
  return { claimed: rows.length, done };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing/events.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/billing/events.js supabase/functions/_shared/billing/events.test.js
git commit -m "Billing: process webhook events (confirm paid before granting), retries, sweep

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/events.js supabase/functions/_shared/billing/events.test.js
```

---

### Task 5: The webhook route

**Files:**
- Create: `supabase/functions/_shared/billing/webhook.js`
- Test: `supabase/functions/_shared/billing/webhook.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { handleWebhook } from './webhook.js';

const SECRET = 'whsec_test';
const NOW = 1_800_000_000;

function request(body, { secret = SECRET, t = NOW, event = 'payment.completed', signature } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const v1 = signature ?? createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return new Request('https://x.supabase.co/functions/v1/billing/webhook', {
    method: 'POST',
    headers: { 'X-CutLuy-Event': event, 'X-CutLuy-Signature': `t=${t},v1=${v1}` },
    body: raw,
  });
}

function makeDeps(over = {}) {
  return {
    secret: SECRET,
    nowSeconds: () => NOW,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    saveEvent: vi.fn(async (evt) => ({ id: 1, attempts: 0, ...evt })),
    runEvent: vi.fn(async () => ({ done: true })),
    ...over,
  };
}

describe('handleWebhook', () => {
  it('verifies, stores, answers 200 and processes in the background', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request({ data: { id: 'PU1' } }), deps);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ ok: true });
    expect(deps.saveEvent).toHaveBeenCalledWith({ cutluy_id: 'PU1', event: 'payment.completed', body: { data: { id: 'PU1' } } });
    await out.background;
    expect(deps.runEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 1, cutluy_id: 'PU1' }));
  });

  it('checks the exact bytes it received (whitespace included)', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request('{ "data" : { "id" : "PU1" } }'), deps);
    expect(out.status).toBe(200);
  });

  it('rejects a bad signature before reading the body as JSON', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request('not json', { signature: 'a'.repeat(64) }), deps);
    expect(out).toEqual({ status: 401, body: { error: 'bad_signature' } });
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('rejects an old delivery', async () => {
    const out = await handleWebhook(request({ data: { id: 'PU1' } }, { t: NOW - 301 }), makeDeps());
    expect(out.status).toBe(401);
  });

  it('answers a repeat delivery without processing it again', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => null) });
    const out = await handleWebhook(request({ data: { id: 'PU1' } }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(deps.runEvent).not.toHaveBeenCalled();
  });

  it('ignores event types it does not know', async () => {
    const deps = makeDeps();
    const out = await handleWebhook(request({ data: { id: 'PU1' } }, { event: 'payment.refunded' }), deps);
    expect(out).toEqual({ status: 200, body: { ok: true, ignored: true } });
    expect(deps.saveEvent).not.toHaveBeenCalled();
  });

  it('refuses a signed body without a payment id', async () => {
    const out = await handleWebhook(request({ data: {} }), makeDeps());
    expect(out).toEqual({ status: 400, body: { error: 'no_payment_id' } });
  });

  it('lets a database failure surface (500) so CutLuy retries', async () => {
    const deps = makeDeps({ saveEvent: vi.fn(async () => { throw new Error('db down'); }) });
    await expect(handleWebhook(request({ data: { id: 'PU1' } }), deps)).rejects.toThrow('db down');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/webhook.test.js`
Expected: FAIL: `Failed to resolve import "./webhook.js"`.

- [ ] **Step 3: Write `webhook.js`**

```js
/**
 * POST /billing/webhook. The raw body is read first and verified before anything parses it; the event is stored
 * once (a repeat delivery is answered and skipped), the answer goes back at once, and the real work runs in the
 * background (`background`, handed to EdgeRuntime.waitUntil by index.ts; the sweep retries anything it misses).
 */
import { EVENT_TYPES, eventPaymentId } from './events.js';
import { verifySignature } from './signature.js';

export async function handleWebhook(req, deps) {
  const raw = await req.text();
  const check = await verifySignature({
    header: req.headers.get('X-CutLuy-Signature'),
    rawBody: raw,
    secret: deps.secret,
    nowSeconds: deps.nowSeconds(),
  });
  if (!check.ok) {
    deps.log.warn('billing: webhook signature rejected', { reason: check.reason });
    return { status: 401, body: { error: 'bad_signature' } };
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return { status: 400, body: { error: 'bad_json' } };
  }
  const event = req.headers.get('X-CutLuy-Event') || body?.event || body?.type || '';
  if (!EVENT_TYPES.includes(event)) return { status: 200, body: { ok: true, ignored: true } };

  const cutluyId = eventPaymentId(body);
  if (!cutluyId) {
    deps.log.error('billing: webhook without a payment id', { event });
    return { status: 400, body: { error: 'no_payment_id' } };
  }

  const row = await deps.saveEvent({ cutluy_id: cutluyId, event, body });
  if (!row) return { status: 200, body: { ok: true, duplicate: true } };
  return { status: 200, body: { ok: true }, background: deps.runEvent(row) };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing/webhook.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/billing/webhook.js supabase/functions/_shared/billing/webhook.test.js
git commit -m "Billing: webhook route (raw body, verify, store once, answer, process in background)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/webhook.js supabase/functions/_shared/billing/webhook.test.js
```

---

### Task 6: The checkout route

**Files:**
- Create: `supabase/functions/_shared/billing/checkout.js`
- Test: `supabase/functions/_shared/billing/checkout.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, expect, it, vi } from 'vitest';
import { CHECKOUT_LIMIT, handleCheckout, publicPayment } from './checkout.js';
import { CutluyError } from './cutluy.js';

const NOW = new Date('2026-12-26T10:00:00Z');
const USER = { id: 'user-1' };
const QUOTE = { ok: true, price_cents: 1499, credit_cents: 0, amount_cents: 1499, current_plan: 'basic' };

const req = (body) => new Request('https://x/functions/v1/billing/checkout', { method: 'POST', body: JSON.stringify(body) });

function makeDeps(over = {}) {
  const rows = new Map();
  return {
    enabled: true,
    now: () => NOW,
    newId: () => 'order-1',
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    getUser: vi.fn(async () => USER),
    cutluy: {
      createPayment: vi.fn(async () => ({ id: 'PU1', status: 'pending', amount: '14.99', currency: 'USD', checkout_url: 'https://cutluy.com/pay/PU1', qr_string: '000201' })),
    },
    db: {
      quote: vi.fn(async () => QUOTE),
      findReusable: vi.fn(async () => null),
      countRecent: vi.fn(async () => 0),
      insertPayment: vi.fn(async (row) => { rows.set(row.id, row); return row; }),
      updatePayment: vi.fn(async (id, patch) => { const row = { ...rows.get(id), ...patch }; rows.set(id, row); return row; }),
    },
    ...over,
  };
}

describe('handleCheckout', () => {
  it('creates a payment with CutLuy and returns its QR', async () => {
    const deps = makeDeps();
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out.status).toBe(200);
    expect(out.body.payment).toEqual({
      id: 'order-1', plan: 'pro', interval: 'month', price_cents: 1499, credit_cents: 0, amount_cents: 1499,
      status: 'pending', qr_string: '000201', checkout_url: 'https://cutluy.com/pay/PU1', period_end: null,
    });
    expect(deps.db.insertPayment).toHaveBeenCalledWith({
      id: 'order-1', user_id: 'user-1', plan_key: 'pro', interval: 'month',
      price_cents: 1499, credit_cents: 0, amount_cents: 1499, credit_from_plan: null, status: 'pending',
    });
    expect(deps.cutluy.createPayment).toHaveBeenCalledWith({
      amountCents: 1499, referenceId: 'order-1', idempotencyKey: 'order-1',
      metadata: { user_id: 'user-1', plan: 'pro', interval: 'month' },
    });
    expect(deps.db.updatePayment).toHaveBeenCalledWith('order-1', {
      cutluy_id: 'PU1', qr_string: '000201', checkout_url: 'https://cutluy.com/pay/PU1',
    });
  });

  it('is off until BILLING_ENABLED', async () => {
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), makeDeps({ enabled: false }));
    expect(out).toEqual({ status: 503, body: { error: 'billing_off' } });
  });

  it('needs a signed-in user', async () => {
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), makeDeps({ getUser: vi.fn(async () => null) }));
    expect(out.status).toBe(401);
  });

  it('refuses a bad plan or interval before asking the database', async () => {
    const deps = makeDeps();
    expect((await handleCheckout(req({ plan: 'pro', interval: 'week' }), deps)).status).toBe(400);
    expect((await handleCheckout(req({ plan: 42, interval: 'month' }), deps)).status).toBe(400);
    expect(deps.db.quote).not.toHaveBeenCalled();
  });

  it('passes a quote refusal through', async () => {
    const deps = makeDeps();
    deps.db.quote.mockResolvedValue({ ok: false, reason: 'downgrade', current_plan: 'ultra', current_period_end: '2027-01-01T00:00:00Z' });
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 409, body: { error: 'downgrade', current_plan: 'ultra', current_period_end: '2027-01-01T00:00:00Z' } });
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('reuses an open QR from the last 10 minutes', async () => {
    const deps = makeDeps();
    const open = { id: 'order-0', plan_key: 'pro', interval: 'month', price_cents: 1499, credit_cents: 0, amount_cents: 1499, status: 'scanned', qr_string: 'q', checkout_url: 'https://cutluy.com/pay/PU0', period_end: null };
    deps.db.findReusable.mockResolvedValue(open);
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out.body.payment.id).toBe('order-0');
    expect(deps.db.findReusable).toHaveBeenCalledWith('user-1', 'pro', 'month', 1499, '2026-12-26T09:50:00.000Z');
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('limits new QRs per user', async () => {
    const deps = makeDeps();
    deps.db.countRecent.mockResolvedValue(CHECKOUT_LIMIT);
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 429, body: { error: 'too_many' } });
    expect(deps.cutluy.createPayment).not.toHaveBeenCalled();
  });

  it('marks the payment failed and answers plainly when CutLuy refuses', async () => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockRejectedValue(new CutluyError(402, 'quota_exceeded', 'Quota used'));
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 503, body: { error: 'payments_paused' } });
    expect(deps.db.updatePayment).toHaveBeenCalledWith('order-1', { status: 'failed' });
    expect(deps.log.error).toHaveBeenCalledWith('billing: CutLuy refused a payment', { status: 402, code: 'quota_exceeded' });
  });

  it('honours Retry-After on 429 without retrying', async () => {
    const deps = makeDeps();
    deps.cutluy.createPayment.mockRejectedValue(new CutluyError(429, 'rate_limited', '', 12));
    const out = await handleCheckout(req({ plan: 'pro', interval: 'month' }), deps);
    expect(out).toEqual({ status: 503, body: { error: 'busy', retry_after: 12 } });
    expect(deps.cutluy.createPayment).toHaveBeenCalledTimes(1);
  });
});

describe('publicPayment', () => {
  it('drops a checkout URL that is not https', () => {
    expect(publicPayment({ id: 'o', plan_key: 'pro', checkout_url: 'javascript:alert(1)' }).checkout_url).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/checkout.test.js`
Expected: FAIL: `Failed to resolve import "./checkout.js"`.

- [ ] **Step 3: Write `checkout.js`**

```js
/**
 * POST /billing/checkout { plan, interval }: the price comes from the database (billing_quote), never the browser.
 * An open QR for the same plan, interval and amount from the last REUSE_MINUTES is returned again; otherwise at
 * most CHECKOUT_LIMIT new QRs per user per window. The payments row is written before CutLuy is called, so its id
 * can be the idempotency key and the webhook can always find it.
 */
import { checkoutFailure } from './cutluy.js';

export const CHECKOUT_LIMIT = 5;
export const WINDOW_MINUTES = 10;
export const REUSE_MINUTES = 10;
const INTERVALS = new Set(['month', 'year']);

async function readJson(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

const safeUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);

/** What the browser gets back: no user id, no CutLuy id. */
export function publicPayment(row) {
  return {
    id: row.id,
    plan: row.plan_key,
    interval: row.interval,
    price_cents: row.price_cents,
    credit_cents: row.credit_cents,
    amount_cents: row.amount_cents,
    status: row.status,
    qr_string: row.qr_string ?? null,
    checkout_url: safeUrl(row.checkout_url),
    period_end: row.period_end ?? null,
  };
}

export async function handleCheckout(req, deps) {
  if (!deps.enabled) return { status: 503, body: { error: 'billing_off' } };
  const user = await deps.getUser(req);
  if (!user) return { status: 401, body: { error: 'Unauthorized' } };

  const { plan, interval } = await readJson(req);
  if (typeof plan !== 'string' || !plan || !INTERVALS.has(interval)) return { status: 400, body: { error: 'bad_request' } };

  const quote = await deps.db.quote(user.id, plan, interval);
  if (!quote?.ok) {
    // Pass the refusal through as { error: reason, ...details } (details: current_plan, current_period_end).
    const details = { ...(quote || {}) };
    const reason = details.reason || 'unknown_plan';
    delete details.ok;
    delete details.reason;
    return { status: 409, body: { error: reason, ...details } };
  }

  const nowMs = deps.now().getTime();
  const reuseSince = new Date(nowMs - REUSE_MINUTES * 60_000).toISOString();
  const open = await deps.db.findReusable(user.id, plan, interval, quote.amount_cents, reuseSince);
  if (open) return { status: 200, body: { payment: publicPayment(open) } };

  const windowSince = new Date(nowMs - WINDOW_MINUTES * 60_000).toISOString();
  if ((await deps.db.countRecent(user.id, windowSince)) >= CHECKOUT_LIMIT) return { status: 429, body: { error: 'too_many' } };

  const id = deps.newId();
  await deps.db.insertPayment({
    id,
    user_id: user.id,
    plan_key: plan,
    interval,
    price_cents: quote.price_cents,
    credit_cents: quote.credit_cents,
    amount_cents: quote.amount_cents,
    // The plan the credit was computed against: apply_payment refuses the credit if the plan changed since.
    credit_from_plan: quote.credit_cents > 0 ? quote.current_plan : null,
    status: 'pending',
  });

  let created;
  try {
    created = await deps.cutluy.createPayment({
      amountCents: quote.amount_cents,
      referenceId: id,
      idempotencyKey: id,
      metadata: { user_id: user.id, plan, interval },
    });
  } catch (err) {
    await deps.db.updatePayment(id, { status: 'failed' });
    const failure = checkoutFailure(err);
    deps.log[failure.level]('billing: CutLuy refused a payment', { status: err?.status ?? 0, code: err?.code ?? 'unknown' });
    return { status: failure.status, body: failure.body };
  }

  const saved = await deps.db.updatePayment(id, {
    cutluy_id: created.id,
    qr_string: created.qr_string,
    checkout_url: created.checkout_url,
  });
  return { status: 200, body: { payment: publicPayment(saved) } };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing/checkout.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/billing/checkout.js supabase/functions/_shared/billing/checkout.test.js
git commit -m "Billing: checkout route (server-side quote, reuse, per-user limit, CutLuy errors)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/checkout.js supabase/functions/_shared/billing/checkout.test.js
```

---

### Task 7: Routes and the Edge Function

**Files:**
- Create: `supabase/functions/_shared/billing/routes.js`, `supabase/functions/_shared/billing/routes.test.js`
- Create: `supabase/functions/billing/index.ts`

- [ ] **Step 1: Write the failing test**

`routes.test.js`:

```js
import { describe, expect, it, vi } from 'vitest';
import { handleBillingRequest } from './routes.js';

const post = (path, headers = {}) => new Request(`https://x.supabase.co/functions/v1/billing/${path}`, { method: 'POST', headers, body: '{}' });

function makeDeps(over = {}) {
  return {
    enabled: false,
    syncSecret: 'sync-secret',
    secret: '',
    now: () => new Date('2026-12-26T10:00:00Z'),
    nowSeconds: () => 1_800_000_000,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    db: { claimDueEvents: vi.fn(async () => []) },
    ...over,
  };
}

describe('handleBillingRequest', () => {
  it('routes checkout and webhook', async () => {
    expect((await handleBillingRequest(post('checkout'), makeDeps())).body).toEqual({ error: 'billing_off' });
    expect((await handleBillingRequest(post('webhook'), makeDeps())).status).toBe(401);
  });

  it('runs the sweep only with the sync secret', async () => {
    const deps = makeDeps();
    expect((await handleBillingRequest(post('sweep'), deps)).status).toBe(401);
    expect((await handleBillingRequest(post('sweep', { 'x-sync-secret': 'wrong-secret' }), deps)).status).toBe(401);
    const ok = await handleBillingRequest(post('sweep', { 'x-sync-secret': 'sync-secret' }), deps);
    expect(ok).toEqual({ status: 200, body: { claimed: 0, done: 0 } });
  });

  it('answers 404 and 405', async () => {
    expect((await handleBillingRequest(post('nope'), makeDeps())).status).toBe(404);
    const get = new Request('https://x.supabase.co/functions/v1/billing/checkout');
    expect((await handleBillingRequest(get, makeDeps())).status).toBe(405);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run supabase/functions/_shared/billing/routes.test.js`
Expected: FAIL: `Failed to resolve import "./routes.js"`.

- [ ] **Step 3: Write `routes.js`**

```js
/**
 * Billing Edge Function routes:
 * - POST /billing/checkout  user JWT: start (or reuse) a KHQR payment for a plan
 * - POST /billing/webhook   CutLuy, signed: store the event, answer, process in the background
 * - POST /billing/sweep     pg_cron, x-sync-secret = BILLING_SYNC_SECRET: retry events not yet processed
 */
import { secretMatches } from '../markets/secret.js';
import { handleCheckout } from './checkout.js';
import { sweep } from './events.js';
import { handleWebhook } from './webhook.js';

export async function handleBillingRequest(req, deps) {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const route = path.slice(path.lastIndexOf('/') + 1);
  if (req.method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } };
  if (route === 'checkout') return handleCheckout(req, deps);
  if (route === 'webhook') return handleWebhook(req, deps);
  if (route === 'sweep') {
    if (!secretMatches(req.headers.get('x-sync-secret'), deps.syncSecret)) return { status: 401, body: { error: 'Unauthorized' } };
    return { status: 200, body: await sweep(deps) };
  }
  return { status: 404, body: { error: 'not_found' } };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run supabase/functions/_shared/billing`
Expected: PASS, every billing test file.

- [ ] **Step 5: Write `supabase/functions/billing/index.ts`**

```ts
// ============================================================
// FinhubKH — billing Edge Function (CutLuy KHQR payments). Spec: docs/specs/2026-12-20-tier-payments-cutluy.md
// Logic: ../_shared/billing/*.js (unit tested in Vitest). This file wires Supabase and CutLuy in.
//   POST /billing/checkout  user JWT: start (or reuse) a payment for a plan
//   POST /billing/webhook   CutLuy (X-CutLuy-Signature): store the event, answer 200, process in the background
//   POST /billing/sweep     pg_cron, x-sync-secret = BILLING_SYNC_SECRET: retry unprocessed events
// Deploy with --no-verify-jwt: CutLuy's webhook carries no Supabase JWT; each route does its own auth.
// ============================================================
// deno-lint-ignore-file no-explicit-any

import { requireUser, serviceClient } from '../_shared/auth.ts';
import { corsHeadersFor, jsonResponse } from '../_shared/cors.ts';
import { createCutluyClient, DEFAULT_BASE_URL } from '../_shared/billing/cutluy.js';
import { LEASE_SECONDS, runEvent } from '../_shared/billing/events.js';
import { handleBillingRequest } from '../_shared/billing/routes.js';

const PAYMENT_COLUMNS =
  'id,user_id,plan_key,interval,price_cents,credit_cents,amount_cents,cutluy_id,status,qr_string,checkout_url,period_start,period_end,paid_at,applied_at,created_at';
const EVENT_COLUMNS = 'id,cutluy_id,event,attempts';

const db = serviceClient();

function must(res: { data: any; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const nowIso = () => new Date().toISOString();

const deps: any = {
  enabled: Deno.env.get('BILLING_ENABLED') === 'true',
  secret: Deno.env.get('CUTLUY_WEBHOOK_SECRET') ?? '',
  syncSecret: Deno.env.get('BILLING_SYNC_SECRET') ?? '',
  cutluy: createCutluyClient({
    apiKey: Deno.env.get('CUTLUY_API_KEY') ?? '',
    baseUrl: Deno.env.get('CUTLUY_BASE_URL') || DEFAULT_BASE_URL,
  }),
  now: () => new Date(),
  nowSeconds: () => Math.floor(Date.now() / 1000),
  newId: () => crypto.randomUUID(),
  log: console,
  getUser: async (req: Request) => {
    try {
      return await requireUser(req);
    } catch (err) {
      if (err instanceof Response) return null;
      throw err;
    }
  },
  db: {
    quote: async (userId: string, plan: string, interval: string) =>
      must(await db.rpc('billing_quote', { p_user: userId, p_plan: plan, p_interval: interval })),
    findReusable: async (userId: string, plan: string, interval: string, amountCents: number, sinceIso: string) =>
      must(
        await db.from('payments').select(PAYMENT_COLUMNS)
          .eq('user_id', userId).eq('plan_key', plan).eq('interval', interval).eq('amount_cents', amountCents)
          .in('status', ['pending', 'scanned']).not('cutluy_id', 'is', null).gte('created_at', sinceIso)
          .order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ),
    countRecent: async (userId: string, sinceIso: string) => {
      const { count, error } = await db.from('payments').select('id', { count: 'exact', head: true })
        .eq('user_id', userId).gte('created_at', sinceIso);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    insertPayment: async (row: any) => must(await db.from('payments').insert(row).select(PAYMENT_COLUMNS).single()),
    updatePayment: async (id: string, patch: any) =>
      must(await db.from('payments').update({ ...patch, updated_at: nowIso() }).eq('id', id).select(PAYMENT_COLUMNS).single()),
    findPaymentByCutluyId: async (cutluyId: string) =>
      must(await db.from('payments').select(PAYMENT_COLUMNS).eq('cutluy_id', cutluyId).maybeSingle()),
    applyPayment: async (orderId: string) => must(await db.rpc('apply_payment', { p_order: orderId })),
    setStatus: async (cutluyId: string, status: string, from: string[]) => {
      must(await db.from('payments').update({ status, updated_at: nowIso() }).eq('cutluy_id', cutluyId).in('status', from));
    },
    finishEvent: async (id: number, patch: any) => {
      must(await db.from('payment_events').update(patch).eq('id', id));
    },
    claimDueEvents: async (limit: number, leaseSeconds: number) => {
      const now = nowIso();
      const due = must(
        await db.from('payment_events').select('id').is('processed_at', null).lte('next_attempt_at', now)
          .order('next_attempt_at', { ascending: true }).limit(limit),
      ) ?? [];
      const lease = new Date(Date.now() + leaseSeconds * 1000).toISOString();
      const claimed: any[] = [];
      for (const { id } of due) {
        // Only one worker wins each row: the update matches only while it is still due.
        const rows = must(
          await db.from('payment_events').update({ next_attempt_at: lease })
            .eq('id', id).is('processed_at', null).lte('next_attempt_at', now).select(EVENT_COLUMNS),
        ) ?? [];
        if (rows[0]) claimed.push(rows[0]);
      }
      return claimed;
    },
  },
  // Stored with a lease, so the sweep leaves it to the background job unless that job dies.
  saveEvent: async ({ cutluy_id, event, body }: any) => {
    const lease = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();
    const rows = must(
      await db.from('payment_events')
        .upsert({ cutluy_id, event, body, next_attempt_at: lease }, { onConflict: 'cutluy_id,event', ignoreDuplicates: true })
        .select(EVENT_COLUMNS),
    ) ?? [];
    return rows[0] ?? null;
  },
};
deps.runEvent = (row: any) => runEvent(row, deps);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  try {
    const result: any = await handleBillingRequest(req, deps);
    if (result.background) {
      const job = result.background.catch((err: any) =>
        console.error('billing: background event failed', { message: err?.message || String(err) }));
      (globalThis as any).EdgeRuntime?.waitUntil?.(job);
    }
    return jsonResponse(result.body, result.status, req);
  } catch (err) {
    console.error('billing: unhandled error', { message: (err as Error)?.message || String(err) });
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }
});
```

- [ ] **Step 6: Type-check the function if Deno is installed**

Run: `command -v deno && deno check supabase/functions/billing/index.ts || echo "deno not installed: skipped"`
Expected: no type errors, or the skip message. (The live deploy in Task 13 bundles it as well.)

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/_shared/billing/routes.js supabase/functions/_shared/billing/routes.test.js supabase/functions/billing/index.ts
git commit -m "Billing: routes and the billing Edge Function

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- supabase/functions/_shared/billing/routes.js supabase/functions/_shared/billing/routes.test.js supabase/functions/billing/index.ts
```

---

### Task 8: The sweep cron job

**Files:**
- Create: `backend/ops/billing_cron.sql`

- [ ] **Step 1: Write the file**

```sql
-- pg_cron job for billing (same pattern as coach_cron.sql):
--   • billing-sweep  every minute: call the billing function's /sweep, which retries webhook events the
--     background job did not finish (CutLuy 429, timeouts, a dead worker).
-- Prerequisites:
--   1. Migration 2026-12-26_payments.sql applied.
--   2. Edge secrets: BILLING_SYNC_SECRET (plus CUTLUY_API_KEY, CUTLUY_WEBHOOK_SECRET, BILLING_ENABLED).
--   3. Vault: billing_sync_secret (same value as BILLING_SYNC_SECRET); markets_functions_url exists.
--   4. supabase functions deploy billing --no-verify-jwt --project-ref eetscgfsqppcwlrzfiqh
-- Run: supabase db query --linked -f backend/ops/billing_cron.sql
-- Re-running updates the job in place (cron.schedule with an existing name).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'billing-sweep',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'markets_functions_url') || '/billing/sweep',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'billing_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $$
);

select jobname, schedule, active from cron.job where jobname = 'billing-sweep';
```

- [ ] **Step 2: Commit**

```bash
git add backend/ops/billing_cron.sql
git commit -m "Billing: pg_cron sweep job

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- backend/ops/billing_cron.sql
```

---

### Task 9: Web: API client and view helpers

**Files:**
- Modify: `package.json`, `package-lock.json` (add `qrcode`)
- Create: `src/api/billing.js`
- Create: `src/lib/billingView.js`, `src/lib/billingView.test.js`

- [ ] **Step 1: Add the QR library**

Run: `npm install qrcode@^1.5.4`
Expected: `package.json` gains `"qrcode": "^1.5.4"` under dependencies.

- [ ] **Step 2: Write the failing test** (`src/lib/billingView.test.js`)

```js
import { describe, expect, it } from 'vitest';
import {
  checkoutErrorMessage, formatDay, inRenewWindow, isFinalStatus, paymentStatusText, planAction, usd,
} from './billingView';

const PLANS = [
  { key: 'basic', sortOrder: 1, cents: 0 },
  { key: 'pro', sortOrder: 2, cents: 1499 },
  { key: 'ultra', sortOrder: 3, cents: 19999 },
];
const plan = (key) => PLANS.find((p) => p.key === key);
const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

describe('usd and formatDay', () => {
  it('formats', () => {
    expect(usd(1499)).toBe('$14.99');
    expect(usd(199990)).toBe('$1,999.90');
    expect(usd(100)).toBe('$1.00');
    expect(formatDay('2027-01-20T03:00:00Z')).toBe('20 Jan 2027');
    expect(formatDay(null)).toBe('');
    expect(formatDay('nope')).toBe('');
  });
});

describe('planAction', () => {
  it('signs up when signed out', () => {
    expect(planAction({ signedIn: false, plan: plan('pro'), currentKey: null, plans: PLANS })).toBe('signup');
  });
  it('upgrades, renews, or shows current / included', () => {
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'basic', plans: PLANS })).toBe('upgrade');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'basic', plans: PLANS })).toBe('current');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'pro', plans: PLANS, periodEnd: '2027-01-01T00:00:00Z' })).toBe('renew');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'pro', plans: PLANS, periodEnd: null })).toBe('current');
    expect(planAction({ signedIn: true, plan: plan('ultra'), currentKey: 'pro', plans: PLANS })).toBe('upgrade');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: 'ultra', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('basic'), currentKey: 'pro', plans: PLANS })).toBe('included');
    expect(planAction({ signedIn: true, plan: plan('pro'), currentKey: null, plans: PLANS })).toBe('upgrade');
  });
});

describe('inRenewWindow', () => {
  const now = new Date('2026-12-26T00:00:00Z');
  it('is true only within 7 days before the end', () => {
    expect(inRenewWindow('2027-01-01T00:00:00Z', now)).toBe(true);
    expect(inRenewWindow('2027-01-03T00:00:01Z', now)).toBe(false);
    expect(inRenewWindow('2026-12-25T00:00:00Z', now)).toBe(false);
    expect(inRenewWindow(null, now)).toBe(false);
  });
});

describe('paymentStatusText and isFinalStatus', () => {
  it('says what is happening', () => {
    expect(paymentStatusText('pending')).toBe('Scan with ABA or any KHQR bank app.');
    expect(paymentStatusText('scanned')).toBe('Opened in your bank app. Waiting for payment…');
    expect(paymentStatusText('paid', 'Pro', '2027-01-20T03:00:00Z')).toBe("You're on Pro until 20 Jan 2027.");
    expect(paymentStatusText('paid', 'Pro', null)).toBe('Payment received.');
    expect(paymentStatusText('expired')).toBe('This QR has expired.');
    expect(paymentStatusText('failed')).toBe('This payment did not go through.');
    expect(['paid', 'expired', 'failed'].every(isFinalStatus)).toBe(true);
    expect(isFinalStatus('scanned')).toBe(false);
  });
});

describe('checkoutErrorMessage', () => {
  it('explains each refusal', () => {
    expect(checkoutErrorMessage(err('billing_off'))).toBe('Payments open soon.');
    expect(checkoutErrorMessage(err('payments_paused'))).toBe('Payments are paused for a moment. Please try again later.');
    expect(checkoutErrorMessage(err('busy', { retryAfter: 12 }))).toBe('Busy right now. Try again in 12 seconds.');
    expect(checkoutErrorMessage(err('too_many'))).toBe('You started several payments in a few minutes. Wait a little, then try again.');
    expect(checkoutErrorMessage(err('downgrade', { details: { current_plan: 'ultra', current_period_end: '2027-01-20T03:00:00Z' } })))
      .toBe("You're on Ultra until 20 Jan 2027. You can move to a lower plan when it ends.");
    expect(checkoutErrorMessage(err('no_end_date'))).toBe('Your plan has no end date, so there is nothing to renew.');
    expect(checkoutErrorMessage(err('provider_unreachable'))).toBe("Couldn't reach the payment service. Try again.");
    expect(checkoutErrorMessage(err('Unauthorized'))).toBe('Sign in again to continue.');
    expect(checkoutErrorMessage(new Error('x'))).toBe("Couldn't start the payment. Try again.");
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/lib/billingView.test.js`
Expected: FAIL: `Failed to resolve import "./billingView"`.

- [ ] **Step 4: Write `src/lib/billingView.js`**

```js
/** Words and choices for paying for a plan (CutLuy KHQR). The server decides prices and periods; this only shows them. */

export const POLL_MS = 3000;
export const POLL_LIMIT_MS = 15 * 60 * 1000;
export const RENEW_WINDOW_DAYS = 7;

const FINAL = new Set(['paid', 'expired', 'failed']);
const PLAN_NAMES = { basic: 'Basic', pro: 'Pro', ultra: 'Ultra' };

export const isFinalStatus = (status) => FINAL.has(status);

export const usd = (cents) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "20 Jan 2027", in Phnom Penh time. Empty for a missing or unreadable date. */
export function formatDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Phnom_Penh' });
}

/** True from 7 days before a plan ends until it ends. */
export function inRenewWindow(periodEnd, now = new Date(), days = RENEW_WINDOW_DAYS) {
  if (!periodEnd) return false;
  const end = Date.parse(periodEnd);
  if (Number.isNaN(end)) return false;
  const left = end - now.getTime();
  return left > 0 && left <= days * 86_400_000;
}

/**
 * Which button a plan card shows: 'signup' | 'current' | 'renew' | 'upgrade' | 'included'.
 * Your own paid plan with an end date can be renewed any time (the time adds on top).
 */
export function planAction({ signedIn, plan, currentKey, plans, periodEnd = null }) {
  if (!signedIn) return 'signup';
  const current = currentKey || 'basic';
  if (plan.key === current) return plan.cents > 0 && periodEnd ? 'renew' : 'current';
  if (plan.cents === 0) return 'included';
  const rank = (key) => plans.find((p) => p.key === key)?.sortOrder ?? 0;
  return rank(plan.key) > rank(current) ? 'upgrade' : 'included';
}

export function paymentStatusText(status, planName = '', periodEnd = null) {
  switch (status) {
    case 'scanned':
      return 'Opened in your bank app. Waiting for payment…';
    case 'paid':
      return periodEnd ? `You're on ${planName} until ${formatDay(periodEnd)}.` : 'Payment received.';
    case 'expired':
      return 'This QR has expired.';
    case 'failed':
      return 'This payment did not go through.';
    default:
      return 'Scan with ABA or any KHQR bank app.';
  }
}

export function checkoutErrorMessage(err) {
  switch (err?.code) {
    case 'billing_off':
      return 'Payments open soon.';
    case 'payments_paused':
      return 'Payments are paused for a moment. Please try again later.';
    case 'busy':
      return `Busy right now. Try again in ${err.retryAfter ?? 30} seconds.`;
    case 'too_many':
      return 'You started several payments in a few minutes. Wait a little, then try again.';
    case 'downgrade': {
      const name = PLAN_NAMES[err.details?.current_plan] || 'a higher plan';
      const until = formatDay(err.details?.current_period_end);
      return `You're on ${name}${until ? ` until ${until}` : ''}. You can move to a lower plan when it ends.`;
    }
    case 'no_end_date':
      return 'Your plan has no end date, so there is nothing to renew.';
    case 'provider_unreachable':
      return "Couldn't reach the payment service. Try again.";
    case 'Unauthorized':
      return 'Sign in again to continue.';
    default:
      return "Couldn't start the payment. Try again.";
  }
}
```

- [ ] **Step 5: Run it to see it pass**

Run: `npx vitest run src/lib/billingView.test.js`
Expected: PASS.

- [ ] **Step 6: Write `src/api/billing.js`**

```js
/** Paying for a plan: the billing Edge Function starts a KHQR payment; our own `payments` row (RLS) tracks it. */
import { SUPABASE_URL, authFetch, authHeaders, getToken } from './auth';

const FN = `${SUPABASE_URL}/functions/v1/billing`;
const REST = `${SUPABASE_URL}/rest/v1`;
const PAYMENT_COLUMNS = 'id,plan_key,interval,price_cents,credit_cents,amount_cents,status,period_end,created_at';

async function parse(res, fallback) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `${fallback} (${res.status})`);
    err.code = body?.error || body?.code;
    err.status = res.status;
    err.retryAfter = body?.retry_after ?? null;
    err.details = body;
    throw err;
  }
  return body;
}

/** Start (or reuse) a payment: `{ id, plan, interval, price_cents, credit_cents, amount_cents, status, qr_string, checkout_url, period_end }`. */
export async function startCheckout(plan, interval) {
  const res = await authFetch(`${FN}/checkout`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ plan, interval }),
  });
  return (await parse(res, 'Could not start the payment')).payment;
}

/** The current state of one of the user's payments (status, period_end), or null. */
export async function getPayment(id) {
  const p = new URLSearchParams({ select: PAYMENT_COLUMNS, id: `eq.${id}`, limit: '1' });
  const res = await authFetch(`${REST}/payments?${p}`, { headers: authHeaders(getToken()) });
  const rows = await parse(res, 'Could not check the payment');
  return rows[0] || null;
}
```

- [ ] **Step 7: Lint and commit**

Run: `npm run lint`
Expected: 0 errors.

```bash
git add src/api/billing.js src/lib/billingView.js src/lib/billingView.test.js
git commit -m "Billing (web): API client and view helpers; add qrcode

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- package.json package-lock.json src/api/billing.js src/lib/billingView.js src/lib/billingView.test.js
```

---

### Task 10: Web: the QR popup

**Files:**
- Create: `src/v2/pages/pricing/CheckoutModal.jsx`
- Modify: `src/v2/pages/pricing/pricing.css` (append the `chk-` rules)

- [ ] **Step 1: Write `CheckoutModal.jsx`**

```jsx
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { LuExternalLink } from 'react-icons/lu';
import { getPayment, startCheckout } from '../../../api/billing';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { POLL_LIMIT_MS, POLL_MS, checkoutErrorMessage, isFinalStatus, paymentStatusText, usd } from '../../../lib/billingView';
import Modal from '../../ui/Modal';
import Spinner from '../../ui/Spinner';

const periodName = (interval) => (interval === 'year' ? '1 year' : '1 month');

/** Pay for a plan with KHQR: starts (or reuses) a payment, shows its QR and watches our own payments row until it is paid. */
export default function CheckoutModal({ plan, interval, onClose }) {
  const { refresh } = useEntitlements();
  const [payment, setPayment] = useState(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setPayment(null);
    setQr('');
    setError('');
    startCheckout(plan.key, interval)
      .then((p) => {
        if (cancelled) return;
        startedAt.current = Date.now();
        setPayment(p);
      })
      .catch((err) => { if (!cancelled) setError(checkoutErrorMessage(err)); });
    return () => { cancelled = true; };
  }, [plan.key, interval, attempt]);

  const qrString = payment?.qr_string;
  useEffect(() => {
    if (!qrString) return undefined;
    let cancelled = false;
    QRCode.toDataURL(qrString, { margin: 1, width: 560, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => { if (!cancelled) setError("Couldn't draw the QR. Use the payment page link instead."); });
    return () => { cancelled = true; };
  }, [qrString]);

  const id = payment?.id;
  const status = payment?.status;
  useEffect(() => {
    if (!id || isFinalStatus(status)) return undefined;
    const timer = setInterval(async () => {
      if (Date.now() - startedAt.current > POLL_LIMIT_MS) {
        setPayment((p) => (p && p.id === id ? { ...p, status: 'expired' } : p));
        return;
      }
      try {
        const row = await getPayment(id);
        if (row) setPayment((p) => (p && p.id === row.id ? { ...p, status: row.status, period_end: row.period_end } : p));
      } catch {
        // A missed check is retried on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, status]);

  useEffect(() => {
    if (status === 'paid') refresh();
  }, [status, refresh]);

  const again = () => setAttempt((n) => n + 1);
  const title = `${plan.name}, ${interval === 'year' ? 'yearly' : 'monthly'}`;

  return (
    <Modal open onClose={onClose} title={title}>
      <div className="chk">
        {error ? (
          <div className="chk-msg" role="alert">
            <p>{error}</p>
            <button type="button" className="v2-btn v2-btn--ghost" onClick={again}>Try again</button>
          </div>
        ) : !payment ? (
          <div className="chk-msg">
            <Spinner />
            <p>Preparing your QR…</p>
          </div>
        ) : (
          <>
            <dl className="chk-sum">
              <div>
                <dt>{plan.name}, {periodName(interval)}</dt>
                <dd className="num">{usd(payment.price_cents)}</dd>
              </div>
              {payment.credit_cents > 0 ? (
                <div className="chk-sum__credit">
                  <dt>Unused time on your current plan</dt>
                  <dd className="num">−{usd(payment.credit_cents)}</dd>
                </div>
              ) : null}
              <div className="chk-sum__total">
                <dt>To pay</dt>
                <dd className="num">{usd(payment.amount_cents)}</dd>
              </div>
            </dl>

            {status === 'paid' ? (
              <div className="chk-msg" role="status">
                <p className="chk-done">{paymentStatusText('paid', plan.name, payment.period_end)}</p>
                <button type="button" className="v2-btn v2-btn--primary" onClick={onClose} data-autofocus>Done</button>
              </div>
            ) : isFinalStatus(status) ? (
              <div className="chk-msg" role="alert">
                <p>{paymentStatusText(status)}</p>
                <button type="button" className="v2-btn v2-btn--primary" onClick={again}>Get a new QR</button>
              </div>
            ) : (
              <>
                <div className="chk-qr">
                  {qr ? <img src={qr} alt={`KHQR code to pay ${usd(payment.amount_cents)}`} width="280" height="280" /> : <Spinner />}
                </div>
                <p className="chk-status" role="status" aria-live="polite">{paymentStatusText(status)}</p>
                {payment.checkout_url ? (
                  <a className="chk-link" href={payment.checkout_url} target="_blank" rel="noreferrer">
                    Open payment page
                    <LuExternalLink aria-hidden="true" />
                  </a>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
```

- [ ] **Step 2: Append to `src/v2/pages/pricing/pricing.css`**

```css
/* ── Checkout (KHQR popup) ───────────────────────────────────────────────── */
.chk { display: grid; gap: 14px; padding-top: 4px; }
.chk-sum { display: grid; gap: 6px; margin: 0; }
.chk-sum > div { display: flex; justify-content: space-between; gap: 12px; }
.chk-sum dt { color: var(--muted); }
.chk-sum dd { margin: 0; }
.chk-sum__credit dd { color: var(--good); }
.chk-sum__total { padding-top: 8px; border-top: 1px solid var(--line); font-weight: 700; }
.chk-sum__total dt { color: inherit; }
.chk-qr {
  display: grid; place-items: center; width: min(100%, 308px); min-height: 308px; margin: 0 auto;
  padding: 14px; border-radius: 12px; background: #fff; /* a QR needs a light, quiet field to scan */
}
.chk-qr img { display: block; width: 100%; height: auto; }
.chk-status { margin: 0; text-align: center; color: var(--muted); }
.chk-link { display: inline-flex; gap: 6px; align-items: center; justify-self: center; color: var(--accent); }
.chk-msg { display: grid; gap: 10px; justify-items: center; text-align: center; padding: 8px 0; }
.chk-msg p { margin: 0; }
.chk-done { font-weight: 700; }
```

- [ ] **Step 3: Build**

Run: `npm run lint && npm run build`
Expected: 0 lint errors; build succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/v2/pages/pricing/CheckoutModal.jsx
git commit -m "Billing (web): KHQR checkout popup

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- src/v2/pages/pricing/CheckoutModal.jsx src/v2/pages/pricing/pricing.css
```

---

### Task 11: Web: pricing buttons, FAQ and the Settings plan card

**Files:**
- Modify: `src/v2/pages/pricing/PricingPage.jsx`
- Modify: `src/v2/pages/pricing/pricing.css` (remove `.prc-cta--soon-featured`)
- Modify: `src/v2/pages/settings/PlanCard.jsx`
- Modify: `src/lib/pricing.js` (remove `UPGRADE_CONTACT_URL`)

- [ ] **Step 1: Remove `UPGRADE_CONTACT_URL` from `src/lib/pricing.js`**

Delete these lines:

```js
/** Where "Contact us to upgrade" goes. Empty until the team gives a link: the button then reads "Coming soon". */
export const UPGRADE_CONTACT_URL = '';
```

Run: `grep -rn UPGRADE_CONTACT_URL src`
Expected: only `PricingPage.jsx` (fixed in the next step).

- [ ] **Step 2: Update `PricingPage.jsx`**

Replace the import block's pricing import and add two imports:

```jsx
import {
  COMPARISON_ROWS, DEFAULT_INTERVAL, DEFAULT_PLANS, INTERVALS, PLAN_TAGLINES, STAT_ROWS,
  comparisonCell, highlightLines, planPricing, plansFromRows, statValue, yearlySavingsLabel, yearlySavingsPct,
} from '../../../lib/pricing';
import { planAction } from '../../../lib/billingView';
import CheckoutModal from './CheckoutModal';
```

Replace the "How do I pay?" FAQ entry:

```jsx
  {
    q: 'How do I pay?',
    a: 'With KHQR: scan the code with ABA or any Cambodian bank app. A plan lasts one month or one year. To renew, pay again; paying early adds the time on top. When you upgrade, the unused time on your current plan comes off the price.',
  },
```

Replace the whole `PlanButton` function:

```jsx
function PlanButton({ action, plan, featured, onBuy }) {
  const tone = featured ? 'v2-btn--primary' : 'v2-btn--ghost';
  switch (action) {
    case 'signup':
      return (
        <Link className={`v2-btn ${tone} v2-btn--lg prc-cta`} to={`${V2_BASE}/login?mode=signup`}>
          {plan.cents === 0 ? 'Start free' : 'Get started'}
        </Link>
      );
    case 'current':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Current plan</span>;
    case 'included':
      return <span className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" aria-disabled="true">Included</span>;
    case 'renew':
      return <button type="button" className="v2-btn v2-btn--ghost v2-btn--lg prc-cta" onClick={onBuy}>Renew {plan.name}</button>;
    default:
      return <button type="button" className={`v2-btn ${tone} v2-btn--lg prc-cta`} onClick={onBuy}>Upgrade to {plan.name}</button>;
  }
}
```

In `PricingPage`, add the popup state under the other `useState` lines:

```jsx
  const [checkout, setCheckout] = useState(null);
```

Replace `const currentKey = …` with:

```jsx
  const currentKey = isAuthenticated ? (entitlements.managed ? entitlements.planKey : 'basic') : null;
```

Replace the `<PlanButton … />` line inside the plan card with:

```jsx
              <PlanButton
                action={planAction({ signedIn: isAuthenticated, plan, currentKey, plans, periodEnd: entitlements.periodEnd })}
                plan={plan}
                featured={featured}
                onBuy={() => setCheckout({ plan, interval })}
              />
```

Just before the component's final closing `</div>`, add:

```jsx
      {checkout ? <CheckoutModal plan={checkout.plan} interval={checkout.interval} onClose={() => setCheckout(null)} /> : null}
```

- [ ] **Step 3: Remove the "coming soon" style from `pricing.css`**

Delete the line:

```css
.prc-cta--soon-featured { border-color: var(--accent); color: var(--accent); }
```

- [ ] **Step 4: Update `PlanCard.jsx`**

Replace the file with:

```jsx
import { Link } from 'react-router-dom';
import { LuArrowRight } from 'react-icons/lu';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import { formatDay, inRenewWindow } from '../../../lib/billingView';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

function limitText(value) {
  return value === null || value === undefined ? 'Unlimited' : String(value);
}

/** Settings: which plan the user is on, until when, and what it allows. Hidden until the tiers migration is live. */
export default function PlanCard() {
  const { entitlements: ent, limit } = useEntitlements();
  if (!ent.managed) return null;

  const until = ent.planKey !== 'basic' ? formatDay(ent.periodEnd) : '';
  const renewSoon = ent.planKey !== 'basic' && inRenewWindow(ent.periodEnd);

  return (
    <GlassCard className="st-card" title="Plan">
      <div className="st-row">
        <div className="st-row__text">
          <p className="st-row__title">
            {ent.planName}{until ? ` · until ${until}` : ''}{' '}
            <Badge tone="accent">{ent.isAdmin ? 'Admin: all features' : 'Current plan'}</Badge>
          </p>
          <p className="st-row__sub">
            {`Trading accounts: ${limitText(limit('accounts'))} · AI analyses per day: ${limitText(limit('ai_credits_per_day'))}`}
          </p>
        </div>
        <Link className={`v2-btn ${renewSoon ? 'v2-btn--primary' : 'v2-btn--ghost'}`} to={`${V2_BASE}/pricing`}>
          {renewSoon ? 'Renew' : 'Compare plans'}
          <LuArrowRight aria-hidden="true" />
        </Link>
      </div>
    </GlassCard>
  );
}
```

- [ ] **Step 5: Run every check**

Run: `npm test && npm run lint && npm run build`
Expected: all pass. (A known unrelated failure: `src/lib/mt5BacktestParse.test.js` needs `ReportTester-308040.html`
next to the journal folder and fails inside worktrees; note it, do not fix it here.)

- [ ] **Step 6: Look at it in the browser**

Run: `npm run dev`, open `http://localhost:5173` + the v2 pricing path while signed in. Check: Basic user sees
"Upgrade to Pro" / "Upgrade to Ultra"; pressing one opens the popup, which (with no deployed function) shows
"Couldn't start the payment. Try again." and a Try again button; Escape closes it; the popup is a bottom sheet on a
phone-width window. Stop the dev server.

- [ ] **Step 7: Commit**

```bash
git commit -m "Billing (web): Upgrade/Renew open the KHQR popup; plan card shows until and Renew

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- src/v2/pages/pricing/PricingPage.jsx src/v2/pages/pricing/pricing.css src/v2/pages/settings/PlanCard.jsx src/lib/pricing.js
```

---

### Task 12: Docs, full checks and review

**Files:**
- Modify: `docs/specs/2026-12-17-tiers-foundation.md` (the "Not built yet" section)
- Modify: `docs/specs/2026-12-20-tier-payments-cutluy.md` (migration file name)

- [ ] **Step 1: Update the tiers spec**

In `docs/specs/2026-12-17-tiers-foundation.md`, replace the line
`- Paying: a provider adapter (checkout + webhook) and \`applyEvent\`. Only the \`manual\` provider exists.` with:

```markdown
- ~~Paying~~: built with CutLuy KHQR (provider `cutluy`), see [2026-12-20-tier-payments-cutluy.md](2026-12-20-tier-payments-cutluy.md).
```

- [ ] **Step 2: Fix the migration name in the payments spec**

In `docs/specs/2026-12-20-tier-payments-cutluy.md`, replace `migration \`2026-12-20_payments.sql\`` with
`migration \`2026-12-26_payments.sql\``.

- [ ] **Step 3: Run everything**

Run: `sh backend/migrations/tests/payments/run.sh && sh backend/migrations/tests/tiers/run.sh && npm test && npm run lint && npm run build`
Expected: all pass (apart from the known MT5 fixture test inside worktrees).

- [ ] **Step 4: Commit**

```bash
git commit -m "Docs: tiers spec points at CutLuy payments

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- docs/specs/2026-12-17-tiers-foundation.md docs/specs/2026-12-20-tier-payments-cutluy.md
```

- [ ] **Step 5: Final review** (main session): dispatch a reviewer over `git diff origin/main...HEAD` with the spec,
  asking especially about: signature handling, idempotency (double delivery, sweep racing the background job,
  apply twice), money (credit maths, $1 floor, amount check), RLS, and anything that could grant a plan without a
  confirmed `paid`. Fix findings, re-run Step 3.

- [ ] **Step 6: Merge** (main session): `git fetch origin`, merge `origin/main`, re-run Step 3, push `HEAD:main`.
  Do **not** deploy the web app yet (Task 13 orders it after the function).

---

### Task 13: Rollout (main session with the user; touches live systems)

Each live step needs what CLAUDE.md asks: migrations and secrets need the user's OK.

- [ ] **Step 1: Supabase CLI access.** The CLI's login answered 403 on 2026-12-20. The user runs `supabase login`;
  check with a read-only query: `supabase --workdir <main checkout> db query --linked "select 1"`.
- [ ] **Step 2: Apply the migration (user's OK).**
  `supabase --workdir <main checkout> db query --linked -f <worktree>/backend/migrations/2026-12-26_payments.sql`
  Then check: `select count(*) from public.payments;` → 0, and
  `select public.billing_quote('<owner user id>', 'pro', 'month');` as service role is not possible from the CLI user,
  so check the function exists: `select proname from pg_proc where proname in ('billing_quote','apply_payment');`.
- [ ] **Step 3: Secrets (user's OK; never inline).** The user writes `CUTLUY_API_KEY` and `CUTLUY_WEBHOOK_SECRET`
  into a file in the scratchpad (or gives a path). Generate `BILLING_SYNC_SECRET` with `openssl rand -hex 32` into the
  same file, plus `BILLING_ENABLED=false`. `supabase secrets set --env-file <file> --project-ref eetscgfsqppcwlrzfiqh`.
  Store the sync secret in Vault from a temp SQL file:
  `select vault.create_secret('<value>', 'billing_sync_secret');` run with `db query --linked -f`. Delete both files.
- [ ] **Step 4: Deploy the function.** From the worktree root:
  `supabase functions deploy billing --no-verify-jwt --project-ref eetscgfsqppcwlrzfiqh`
- [ ] **Step 5: Smoke test.** `curl -s -X POST https://eetscgfsqppcwlrzfiqh.supabase.co/functions/v1/billing/webhook -d '{}'`
  → `{"error":"bad_signature"}`; `…/billing/sweep` without the header → `{"error":"Unauthorized"}`.
- [ ] **Step 6: Cron.** `supabase --workdir <main checkout> db query --linked -f <worktree>/backend/ops/billing_cron.sql`;
  a minute later `select status, return_message from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'billing-sweep') order by start_time desc limit 3;`
  → succeeded; and `select status_code, content from net._http_response order by created desc limit 3;` → 200 `{"claimed":0,"done":0,"reconciled":0}`.
- [ ] **Step 7: Webhook URL (user).** In the CutLuy dashboard, add
  `https://eetscgfsqppcwlrzfiqh.supabase.co/functions/v1/billing/webhook` and send a test delivery. Check the function
  logs: a signature failure means the secret is wrong; a stored row in `payment_events` shows the real body shape —
  confirm `eventPaymentId` reads it (adjust and redeploy if not).
- [ ] **Step 8: Web deploy.** With the deploy skill (Vercel CLI from a clean `git archive origin/main`). First run
  `git log <last-deployed-sha>..origin/main` and stop if it holds unreviewed commits from other sessions.
  With `BILLING_ENABLED=false` the popup says "Payments open soon."
- [ ] **Step 9: Turn it on (user's OK).** Set `BILLING_ENABLED=true` (env file, as in Step 3). The owner buys Pro monthly ($9.99). Check `payments` (status paid, period set), `payment_events` (processed), `subscriptions`
  (pro, cutluy, end in a month), and that Settings shows "Pro · until …".
- [ ] **Step 10: Memory.** Save a project memory: billing live date, secrets' names (not values), the cron job, and
  where to look when a payment does not switch a plan on (`payment_events.last_error`, function logs).
