-- What the chains charge, as they publish it. Everyone signed in may read; only the daily job writes.

create table public.branches (
  id text primary key,                 -- '<chain>:<store id>'
  chain text not null,
  chain_name text not null,
  store_id text not null,
  name text not null,
  address text not null,
  price_file text not null,
  updated_at timestamptz not null
);

create table public.products (
  chain text not null,
  code text not null,
  barcode text,                        -- the same in every chain; null for a chain's internal codes
  name text not null,
  manufacturer text not null,
  quantity numeric,
  unit text not null,
  weighted boolean not null,
  primary key (chain, code)
);
create index products_barcode on public.products (barcode) where barcode is not null;

create table public.prices (
  branch_id text not null references public.branches on delete cascade,
  code text not null,
  price numeric(10, 2) not null check (price > 0),
  primary key (branch_id, code)
);

create table public.promotions (
  branch_id text not null references public.branches on delete cascade,
  id text not null,
  description text not null,
  starts timestamp,                    -- Israel time, as published
  ends timestamp not null,
  clubs text[] not null,               -- empty: for everyone
  min_basket numeric not null,
  codes text[] not null,
  offer jsonb not null,                -- the Offer type in packages/prices/src/promos.ts
  primary key (branch_id, id)
);
create index promotions_codes on public.promotions using gin (codes);

alter table public.branches enable row level security;
alter table public.products enable row level security;
alter table public.prices enable row level security;
alter table public.promotions enable row level security;

create policy "signed in may read" on public.branches for select to authenticated using (true);
create policy "signed in may read" on public.products for select to authenticated using (true);
create policy "signed in may read" on public.prices for select to authenticated using (true);
create policy "signed in may read" on public.promotions for select to authenticated using (true);

grant select on public.branches, public.products, public.prices, public.promotions to authenticated;
grant all on public.branches, public.products, public.prices, public.promotions to service_role;

-- Replaces what is known about one branch, all or nothing. Rows that did not change are left alone: most prices stay
-- the same from day to day, and rewriting them would fill the database with dead rows.
create function public.save_branch_prices(p_branch jsonb, p_items jsonb, p_promos jsonb) returns void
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

  insert into public.products as old
  select v_chain, i.code, i.barcode, i.name, i.manufacturer, i.quantity, i.unit, i.weighted
  from jsonb_to_recordset(p_items) as i(code text, barcode text, name text, manufacturer text, quantity numeric,
    unit text, weighted boolean)
  order by i.code
  on conflict (chain, code) do update set barcode = excluded.barcode, name = excluded.name,
    manufacturer = excluded.manufacturer, quantity = excluded.quantity, unit = excluded.unit, weighted = excluded.weighted
  where old is distinct from excluded;

  delete from public.prices p where p.branch_id = v_id
    and not exists (select from jsonb_to_recordset(p_items) as i(code text) where i.code = p.code);
  insert into public.prices as old
  select v_id, i.code, i.price from jsonb_to_recordset(p_items) as i(code text, price numeric)
  on conflict (branch_id, code) do update set price = excluded.price where old.price is distinct from excluded.price;

  delete from public.promotions where branch_id = v_id;
  insert into public.promotions
  select v_id, p.id, p.description, p.starts, p.ends, p.clubs, p.min_basket, p.codes, p.offer
  from jsonb_to_recordset(coalesce(p_promos, '[]')) as p(id text, description text, starts timestamp, ends timestamp,
    clubs text[], min_basket numeric, codes text[], offer jsonb);
end $$;

revoke execute on function public.save_branch_prices from public, anon, authenticated;
grant execute on function public.save_branch_prices to service_role;
