-- Yearly prices end in .99 like the monthly ones: Pro $99.99/year, Ultra $1,999.99/year.
-- Re-runnable. Only touches the yearly price of Pro and Ultra; list prices and monthly prices are unchanged.
begin;

update public.plans set yearly_price_cents = 9999 where key = 'pro' and yearly_price_cents is distinct from 9999;
update public.plans set yearly_price_cents = 199999 where key = 'ultra' and yearly_price_cents is distinct from 199999;

commit;
