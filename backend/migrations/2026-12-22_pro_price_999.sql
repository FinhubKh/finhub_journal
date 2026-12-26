-- Pro price: $14.99 -> $9.99 per month (yearly = 10 x monthly = $99.90). List price stays $20.
-- Re-runnable. Only touches the Pro row; Basic and Ultra are unchanged.
begin;

update public.plans
   set price_cents = 999, yearly_price_cents = 9990
 where key = 'pro' and (price_cents <> 999 or yearly_price_cents is distinct from 9990);

commit;
