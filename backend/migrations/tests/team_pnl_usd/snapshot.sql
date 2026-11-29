-- Run after the baseline (2026-11-28) and before the new migration: what must not change.
create table public.harness_fn_before as
select p.proname::text as proname, p.prosecdef, p.proconfig, p.provolatile, p.proowner,
       coalesce(p.proacl::text, '') as proacl,
       pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('get_teams_leaderboard', 'get_team_details');

create table public.harness_teams_acl_before as
select coalesce(relacl::text, '') as relacl from pg_class where oid = 'public.teams'::regclass;

create table public.harness_teams_colacl_before as
select attname::text, coalesce(attacl::text, '') as attacl
from pg_attribute where attrelid = 'public.teams'::regclass and attnum > 0 and not attisdropped;
