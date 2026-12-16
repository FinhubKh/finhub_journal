-- Enforce the rest of the plan limits (spec: docs/specs/2026-12-17-tiers-foundation.md):
--   chart_layouts  = symbols with saved drawings     chart_indicators = indicators saved on one chart
--   trade_images   = trade screenshots in total
-- Also Basic backtests 12 -> 10. Re-runnable. Needs 2026-12-17_tiers.sql and 2026-12-02_chart_layouts.sql.
--
-- Nothing is removed: a user already over a limit keeps what they have; the triggers only block going higher.
-- Admins count as Ultra. Writes with no JWT (service role / SQL editor) are not limited.

begin;

set local lock_timeout = '5s';

-- ── Basic backtests 10 (only if still at the old 12, so a later manual edit is kept) ──
update public.plans
   set limits = jsonb_set(limits, '{backtests}', '10'::jsonb)
 where key = 'basic' and limits ->> 'backtests' = '12';

-- ── One limit of a user's plan (null = unlimited or not set). Internal: not callable by API roles. ──
create or replace function public.plan_limit(p_user_id uuid, p_key text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (p.limits ->> p_key)::integer
    from public.plans p
   where p.key = case
     when exists (select 1 from public.profiles pr where pr.id = p_user_id and pr.role = 'admin') then 'ultra'
     else public.user_plan_key(p_user_id)
   end
$$;
revoke all on function public.plan_limit(uuid, text) from public, anon, authenticated;

-- ── Chart layouts: saved-drawing symbols and indicators per chart ──────────
-- chart_layouts keeps one row per user and symbol; layout = { drawings: [...], indicators: [...] }.
-- A symbol "counts" once it has at least one drawing.
create or replace function public.enforce_chart_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_layouts integer;
  v_inds    integer;
  new_draw  integer;
  old_draw  integer := 0;
  new_ind   integer;
  old_ind   integer := 0;
  v_count   integer;
begin
  if auth.uid() is null then
    return new;
  end if;

  new_draw := case when jsonb_typeof(new.layout -> 'drawings') = 'array' then jsonb_array_length(new.layout -> 'drawings') else 0 end;
  new_ind  := case when jsonb_typeof(new.layout -> 'indicators') = 'array' then jsonb_array_length(new.layout -> 'indicators') else 0 end;
  if tg_op = 'UPDATE' then
    old_draw := case when jsonb_typeof(old.layout -> 'drawings') = 'array' then jsonb_array_length(old.layout -> 'drawings') else 0 end;
    old_ind  := case when jsonb_typeof(old.layout -> 'indicators') = 'array' then jsonb_array_length(old.layout -> 'indicators') else 0 end;
  end if;

  v_inds := public.plan_limit(new.user_id, 'chart_indicators');
  if v_inds is not null and new_ind > v_inds and new_ind > old_ind then
    raise exception 'Your plan allows % indicators per chart. Upgrade to add more.', v_inds
      using errcode = 'P0001', detail = 'plan_limit:chart_indicators';
  end if;

  v_layouts := public.plan_limit(new.user_id, 'chart_layouts');
  if v_layouts is not null and new_draw > 0 and old_draw = 0 then
    select count(*) into v_count
      from public.chart_layouts c
     where c.user_id = new.user_id
       and c.symbol <> new.symbol
       and jsonb_typeof(c.layout -> 'drawings') = 'array'
       and jsonb_array_length(c.layout -> 'drawings') > 0;
    if v_count >= v_layouts then
      raise exception 'Your plan saves drawings on % symbol(s). Upgrade to save more.', v_layouts
        using errcode = 'P0001', detail = 'plan_limit:chart_layouts';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_chart_plan_limits() from public, anon, authenticated;

drop trigger if exists chart_layouts_plan_limits on public.chart_layouts;
create trigger chart_layouts_plan_limits
  before insert or update on public.chart_layouts
  for each row execute function public.enforce_chart_plan_limits();

-- ── Trade screenshots: total per user ──────────────────────────────────────
create or replace function public.enforce_trade_image_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer;
  v_count integer;
begin
  if auth.uid() is null then
    return new;
  end if;
  v_limit := public.plan_limit(new.user_id, 'trade_images');
  if v_limit is null then
    return new;
  end if;
  select count(*) into v_count from public.trade_images where user_id = new.user_id;
  if v_count >= v_limit then
    raise exception 'Your plan allows % trade screenshots. Upgrade to add more.', v_limit
      using errcode = 'P0001', detail = 'plan_limit:trade_images';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_trade_image_plan_limit() from public, anon, authenticated;

drop trigger if exists trade_images_plan_limit on public.trade_images;
create trigger trade_images_plan_limit
  before insert on public.trade_images
  for each row execute function public.enforce_trade_image_plan_limit();

commit;
