-- pg_cron jobs for the AI Coach (same pattern as economic_calendar_predict_cron.sql):
--   • coach-enqueue  every 15 min: queue due daily/weekly debriefs (pure SQL)
--   • coach-run      every 5 min: call the coach function's /run once (one debrief). Raise the
--     generate_series below to post in parallel once SEA-LION's rate limit is known.
-- Prerequisites:
--   1. Migrations 2026-12-11_ai_coach.sql and 2026-12-11_coach_notes_rpc.sql applied.
--   2. Edge secrets: COACH_ENABLED=true, COACH_SYNC_SECRET, SEALION_API_KEYS and/or SEALION_API_KEY (EMBED_FUNCTION_SECRET exists).
--   3. Vault: coach_sync_secret (same value as COACH_SYNC_SECRET); markets_functions_url exists.
--   4. supabase functions deploy coach --project-ref eetscgfsqppcwlrzfiqh
-- Run: supabase db query --linked -f backend/ops/coach_cron.sql
-- Re-running updates the jobs in place (cron.schedule with an existing name).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'coach-enqueue',
  '*/15 * * * *',
  $$ select public.enqueue_coach_debriefs(); $$
);

select cron.schedule(
  'coach-run',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'markets_functions_url') || '/coach/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'coach_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id
  from generate_series(1, 1);
  $$
);

select jobname, schedule, active
from cron.job
where jobname like 'coach-%'
order by jobname;
