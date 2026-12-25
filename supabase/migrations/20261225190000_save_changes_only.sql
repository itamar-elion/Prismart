-- Saving a large branch ran into the database's time limit. `on conflict do update ... where` skips the update of a row
-- that did not change, but only after it has worked out the row's generated column and locked it, which is a write. So
-- the rows that did not change are now left out before the insert, and promotions are compared too instead of being
-- replaced each time.
create or replace function public.save_branch_prices(p_branch jsonb, p_items jsonb, p_promos jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_chain text := p_branch ->> 'chain';
  v_id text := (p_branch ->> 'chain') || ':' || (p_branch ->> 'store_id');
begin
  if coalesce(jsonb_array_length(p_items), 0) = 0 then
    raise exception 'No prices for %', v_id;
  end if;

  insert into public.branches values (v_id, v_chain, p_branch ->> 'chain_name', p_branch ->> 'store_id',
    p_branch ->> 'name', p_branch ->> 'address', p_branch ->> 'price_file', now())
  on conflict (id) do update set chain_name = excluded.chain_name, name = excluded.name, address = excluded.address,
    price_file = excluded.price_file, updated_at = excluded.updated_at;

  insert into public.products
  select v_chain, i.code, i.barcode, i.name, i.manufacturer, i.quantity, i.unit, i.weighted
  from jsonb_to_recordset(p_items) as i(code text, barcode text, name text, manufacturer text, quantity numeric,
    unit text, weighted boolean)
  where not exists (select from public.products old where old.chain = v_chain and old.code = i.code
    and (old.barcode, old.name, old.manufacturer, old.quantity, old.unit, old.weighted)
      is not distinct from (i.barcode, i.name, i.manufacturer, i.quantity, i.unit, i.weighted))
  order by i.code
  on conflict (chain, code) do update set barcode = excluded.barcode, name = excluded.name,
    manufacturer = excluded.manufacturer, quantity = excluded.quantity, unit = excluded.unit, weighted = excluded.weighted;

  delete from public.prices p where p.branch_id = v_id
    and not exists (select from jsonb_to_recordset(p_items) as i(code text) where i.code = p.code);
  insert into public.prices
  select v_id, i.code, i.price from jsonb_to_recordset(p_items) as i(code text, price numeric(10, 2))
  where not exists (select from public.prices old where old.branch_id = v_id and old.code = i.code and old.price = i.price)
  on conflict (branch_id, code) do update set price = excluded.price;

  delete from public.promotions old where old.branch_id = v_id and not exists (
    select from jsonb_to_recordset(coalesce(p_promos, '[]')) as p(id text, description text, starts timestamp,
      ends timestamp, clubs text[], min_basket numeric, codes text[], offer jsonb)
    where p.id = old.id and (p.description, p.starts, p.ends, p.clubs, p.min_basket, p.codes, p.offer)
      is not distinct from (old.description, old.starts, old.ends, old.clubs, old.min_basket, old.codes, old.offer));
  insert into public.promotions
  select v_id, p.id, p.description, p.starts, p.ends, p.clubs, p.min_basket, p.codes, p.offer
  from jsonb_to_recordset(coalesce(p_promos, '[]')) as p(id text, description text, starts timestamp, ends timestamp,
    clubs text[], min_basket numeric, codes text[], offer jsonb)
  where not exists (select from public.promotions old where old.branch_id = v_id and old.id = p.id);
end $$;
