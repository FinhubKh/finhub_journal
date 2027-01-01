-- Owner backtest RPCs should not be callable by anon. Shared fetch stays public.
-- Not applied automatically: run in the SQL editor after review.

revoke all on function public.set_backtest_public(uuid, boolean) from public, anon;
grant execute on function public.set_backtest_public(uuid, boolean) to authenticated;

revoke all on function public.regenerate_backtest_share_token(uuid) from public, anon;
grant execute on function public.regenerate_backtest_share_token(uuid) to authenticated;

revoke all on function public.get_shared_backtest(text) from public;
grant execute on function public.get_shared_backtest(text) to anon, authenticated;

notify pgrst, 'reload schema';
