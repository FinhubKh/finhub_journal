-- Journal note search for the coach Edge Function (service role). Same search as
-- match_journal_embeddings, but the worker has no user JWT, so the caller passes the user id.
-- Service-only: never grant this to anon or authenticated. Re-runnable.

create or replace function public.coach_match_journal_embeddings(
  p_user_id uuid,
  p_account_id uuid,
  p_query_embedding vector(384),
  p_from date default null,
  p_to date default null,
  p_match_count int default 6
)
returns table (content text, metadata jsonb, similarity float8)
language sql
stable
security definer
set search_path = public
as $$
  select je.content, je.metadata, (1 - (je.embedding <=> p_query_embedding))::float8 as similarity
  from public.journal_embeddings je
  where je.user_id = p_user_id
    and (je.account_id = p_account_id or je.account_id is null)
    and (p_from is null or (je.metadata->>'date')::date >= p_from)
    and (p_to is null or (je.metadata->>'date')::date <= p_to)
  order by je.embedding <=> p_query_embedding
  limit least(greatest(p_match_count, 1), 20);
$$;

revoke all on function public.coach_match_journal_embeddings(uuid, uuid, vector, date, date, int) from public, anon, authenticated;
grant execute on function public.coach_match_journal_embeddings(uuid, uuid, vector, date, date, int) to service_role;
