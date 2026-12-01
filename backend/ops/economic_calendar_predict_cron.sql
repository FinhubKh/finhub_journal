-- pg_cron schedules for economic-calendar-predict:
--   • Daily 06:07 UTC — main batch (off the quarter-hour vs economic-calendar-sync)
--   • Every 2 hours at :37 — near-release high-impact refresh window
-- Reuses Vault secrets (`markets_functions_url`, `markets_sync_secret`).
--
-- Prerequisites:
--   1. Prediction migrations applied (2026-11-28 … 2026-11-30).
--   2. Edge secrets: GEMINI_API_KEY; optional GEMINI_MODEL, GEMINI_FALLBACK_MODEL,
--      GEMINI_HIGH_IMPACT_MODEL (default gemini-3.5-flash for high-impact).
--   3. Deploy: supabase functions deploy economic-calendar-predict --project-ref <ref>
--   4. Run this file: supabase db query --linked -f backend/ops/economic_calendar_predict_cron.sql

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'economic-calendar-predict',
  '7 6 * * *',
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

select cron.schedule(
  'economic-calendar-predict-refresh',
  '37 */2 * * *',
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
where jobname like 'economic-calendar-predict%'
order by jobname;
