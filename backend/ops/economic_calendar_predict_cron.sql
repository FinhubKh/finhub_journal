-- Daily pg_cron schedule for economic-calendar-predict (06:15 UTC every day).
-- Reuses the existing Vault secrets (`markets_functions_url` and `markets_sync_secret`).
--
-- Prerequisites:
--   1. Run backend/migrations/2026-11-28_economic_calendar_predictions.sql
--   2. Set Edge Function secret: supabase secrets set GEMINI_API_KEY="<your key>" --project-ref <ref>
--   3. Deploy Edge Function: supabase functions deploy economic-calendar-predict --project-ref <ref>
--   4. Run this file: supabase db query --linked -f backend/ops/economic_calendar_predict_cron.sql

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'economic-calendar-predict',
  '15 6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'markets_functions_url') || '/economic-calendar-predict',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'markets_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
  $$
);

select jobname, schedule, active
from cron.job
where jobname = 'economic-calendar-predict';
