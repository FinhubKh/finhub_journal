-- pg_cron job for billing (same pattern as coach_cron.sql):
--   • billing-sweep  every minute: call the billing function's /sweep, which retries webhook events the
--     background job did not finish (CutLuy 429, timeouts, a dead worker) and reconciles payments whose webhook
--     never arrived, by asking CutLuy (claim_payment_events, claim_open_payments).
--     Reconcile uses payments.updated_at as "last checked": claim_open_payments sets it and takes the oldest first.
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
