-- Daily pg_cron schedule for economic-calendar-predict (06:07 UTC every day: off the
-- quarter-hour, so it never starts together with the 15-minute economic-calendar-sync).
-- Reuses the existing Vault secrets (`markets_functions_url` and `markets_sync_secret`).
--
-- Prerequisites:
--   1. Run backend/migrations/2026-11-28_economic_calendar_predictions.sql, then
--      backend/migrations/2026-11-29_economic_calendar_predictions_fixes.sql
--   2. Set the Edge Function secret from a file, never with the key on the command line (it
--      would stay in shell history and the process list). In a git-ignored file outside the
--      repo, e.g. ~/.config/finhub/gemini.env, holding one line GEMINI_API_KEY=<your key>:
--        supabase secrets set --env-file ~/.config/finhub/gemini.env --project-ref <ref>
--      Optional, same way: GEMINI_MODEL (default gemini-3.5-flash-lite) and
--      GEMINI_FALLBACK_MODEL (default gemini-3.1-flash-lite).
--   3. Deploy Edge Function: supabase functions deploy economic-calendar-predict --project-ref <ref>
--   4. Run this file: supabase db query --linked -f backend/ops/economic_calendar_predict_cron.sql
--
-- An existing job only needs its schedule moved (cron.schedule with the same name also
-- replaces it):
--   select cron.alter_job(jobid, schedule := '7 6 * * *')
--   from cron.job where jobname = 'economic-calendar-predict';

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

select jobname, schedule, active
from cron.job
where jobname = 'economic-calendar-predict';
