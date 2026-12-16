-- Yearly prices for the plans: 2 months free, so yearly = 10 x monthly (list and charged).
-- Re-runnable. Needs 2026-12-17_tiers.sql. Existing yearly values are never overwritten.
begin;

alter table public.plans add column if not exists yearly_list_price_cents integer;
alter table public.plans add column if not exists yearly_price_cents integer;

update public.plans set yearly_list_price_cents = list_price_cents * 10, yearly_price_cents = price_cents * 10
 where yearly_price_cents is null and key in ('basic', 'pro', 'ultra');

commit;
