-- Where to shop: the prices of what is on one list, and three more choices of a household. The calculation itself is on
-- the phone (packages/basket), so that hiding a branch or changing a setting needs no reception.

-- What every branch charges for the products in p_wanted: {"barcodes": [...], "codes": {"<chain>": [...]}}. A branch whose
-- prices are more than two days old is named with its time and without prices, because it isn't recommended. Only
-- promotions that hold now and are for everyone: a household can't say yet which clubs it is in. Times are Israel's.
-- Products are numbered by their place in `products`; a branch's `prices` go in the same order, null where it doesn't sell
-- one. It reads as the person who asks, so the policies on the tables hold here too. The answer is Prices in
-- mobile/src/shop/prices.ts.
create function public.prices_for(p_wanted jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_now timestamp := date_trunc('minute', now() at time zone 'Asia/Jerusalem');
  v_barcodes text[];
  v_answer jsonb;
begin
  if jsonb_typeof(p_wanted -> 'barcodes') is distinct from 'array' or jsonb_typeof(p_wanted -> 'codes') is distinct from 'object'
    or length(p_wanted::text) > 200000
    or exists (select from jsonb_each(p_wanted -> 'codes') as c where jsonb_typeof(c.value) <> 'array') then
    raise exception 'bad_request';
  end if;
  v_barcodes := array(select distinct value from jsonb_array_elements_text(p_wanted -> 'barcodes'));

  with found as materialized (
    select p.chain, p.code, p.barcode, p.name, p.weighted from public.products p where p.barcode = any (v_barcodes)
    union
    select p.chain, p.code, p.barcode, p.name, p.weighted
    from jsonb_each(p_wanted -> 'codes') as c cross join jsonb_array_elements_text(c.value) as v
    join public.products p on p.chain = c.key and p.code = v
  ), wanted as materialized (
    -- A barcode is one product in all the chains; any other code belongs to its chain alone.
    select *, dense_rank() over (order by code, barcode, weighted, case when barcode is null then chain end) - 1 as n from found
  ), sold as materialized (
    select n, min(code) as code, min(barcode) as barcode, bool_or(weighted) as weighted, min(name) as name from wanted group by n
  ), shops as materialized (
    select b.*, t.as_of, t.as_of > v_now - interval '2 days' as fresh
    from public.branches b
    cross join lateral regexp_match(b.price_file, '-(20\d{2})(\d{2})(\d{2})-?([0-2]\d)([0-5]\d)') as f
    cross join lateral (select format('%s-%s-%s %s:%s', f[1], f[2], f[3], f[4], f[5]) as text) as file
    -- When the chain wrote the file, which its name says: reading an old file again doesn't make its prices newer.
    cross join lateral (select least(date_trunc('minute', b.updated_at at time zone 'Asia/Jerusalem'),
      case when pg_input_is_valid(file.text, 'timestamp') then file.text::timestamp end) as as_of) as t
  ), known as materialized (
    select r.branch_id, w.n, r.price
    from shops s join wanted w on w.chain = s.chain join public.prices r on r.branch_id = s.id and r.code = w.code
    where s.fresh
  ), priced as (
    select s.id as branch_id, jsonb_agg(k.price order by i.n) as prices
    from shops s cross join sold i left join known k on k.branch_id = s.id and k.n = i.n
    where s.fresh group by s.id
  ), running as materialized (
    -- One promotion runs in many branches of a chain, so it is worked on and sent once.
    select s.chain, p.id, p.description, p.starts, p.ends, p.min_basket, p.offer, p.codes, array_agg(s.id order by s.id) as branches,
      row_number() over () as row
    from shops s join public.promotions p on p.branch_id = s.id
    where s.fresh and p.clubs = '{}' and (p.starts is null or p.starts <= v_now) and p.ends >= v_now
      and p.codes && (select array_agg(distinct code) from wanted)
    group by s.chain, p.id, p.description, p.starts, p.ends, p.min_basket, p.offer, p.codes
  ), listed as (
    select r.row, array_agg(w.n order by w.n) as products
    from running r cross join unnest(r.codes) as c(code) join wanted w on w.chain = r.chain and w.code = c.code
    group by r.row
  )
  select jsonb_build_object(
    'now', to_char(v_now, 'YYYY-MM-DD"T"HH24:MI'),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'chain', s.chain, 'chainName', s.chain_name, 'name', s.name,
        'address', s.address, 'asOf', to_char(s.as_of, 'YYYY-MM-DD"T"HH24:MI'), 'fresh', s.fresh,
        'prices', coalesce(p.prices, '[]')) order by s.id)
      from shops s left join priced p on p.branch_id = s.id), '[]'),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('code', code, 'barcode', barcode, 'name', name, 'weighted', weighted) order by n)
      from sold), '[]'),
    'promos', coalesce((
      select jsonb_agg(jsonb_build_object('branches', branches, 'id', id, 'description', description,
        'starts', to_char(starts, 'YYYY-MM-DD"T"HH24:MI'), 'ends', to_char(ends, 'YYYY-MM-DD"T"HH24:MI'),
        'minBasket', min_basket, 'products', l.products, 'offer', offer) order by chain, id, branches)
      from running join listed l using (row)), '[]'))
  into v_answer;
  return v_answer;
end;
$$;
revoke execute on function public.prices_for(jsonb) from public, anon;
grant execute on function public.prices_for(jsonb) to authenticated;

-- Three more things a household can set. As before the function returns only what belongs in the value, or null.
--   benefit:<id>   learns `min`, the least purchase the discount asks for
--   away:<chain>, away:<chain>:<store id>   a chain or a branch the household never goes to; the value is its name
--   trip           an accepted split: the two branches, and the items that are bought at the second one
create or replace function private.checked_setting(p_key text, p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_percent numeric;
  v_amount numeric;
begin
  case
    when p_key = 'kosher' then
      return case when p in ('"any"', '"kosher"', '"mehadrin"') then p end;
    when p_key = 'secondStop' then
      return case when jsonb_typeof(p) = 'boolean' then p end;
    when p_key = 'leastSaving' then
      return to_jsonb(private.checked_number(p, 10000));
    when p_key = 'area' then
      return case when jsonb_typeof(p) = 'string' then to_jsonb(left(btrim(p #>> '{}'), 60)) end;
    when p_key ~ '^away:[^:\s]{1,20}(:[^:\s]{1,20})?$' then
      return case when jsonb_typeof(p) = 'string' then to_jsonb(nullif(left(btrim(p #>> '{}'), 120), '')) end;
    when p_key = 'trip' then
      if jsonb_typeof(p -> 'main') is distinct from 'string' or length(p ->> 'main') not between 1 and 120
        or jsonb_typeof(p -> 'second') is distinct from 'string' or length(p ->> 'second') not between 1 and 120
        or jsonb_typeof(p -> 'moved') is distinct from 'array' then
        return null;
      end if;
      if jsonb_array_length(p -> 'moved') not between 1 and 500
        or exists (select from jsonb_array_elements(p -> 'moved') as i
          where jsonb_typeof(i) <> 'string' or not pg_input_is_valid(i #>> '{}', 'uuid')) then
        return null;
      end if;
      return jsonb_build_object('main', p ->> 'main', 'second', p ->> 'second', 'moved', p -> 'moved');
    when p_key ~ '^benefit:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      v_percent := private.checked_number(p -> 'off' -> 'percent', 100);
      v_amount := private.checked_number(p -> 'off' -> 'amount', 10000);
      if jsonb_typeof(p -> 'chain') is distinct from 'string' or length(p ->> 'chain') not between 1 and 40
        or coalesce(p ->> 'shownOn', '') not in ('receipt', 'card')
        or (v_percent is null) = (v_amount is null)
        or p ->> 'cap' is not null and private.checked_number(p -> 'cap', 10000) is null
        or p ->> 'min' is not null and private.checked_number(p -> 'min', 10000) is null then
        return null;
      end if;
      return jsonb_build_object('chain', p ->> 'chain', 'shownOn', p ->> 'shownOn',
        'off', case when v_percent is null then jsonb_build_object('amount', v_amount)
          else jsonb_build_object('percent', v_percent) end,
        'cap', private.checked_number(p -> 'cap', 10000), 'min', private.checked_number(p -> 'min', 10000));
    else
      return null;
  end case;
end;
$$;

-- As it was, but for what can be taken back: a benefit, a place that was hidden, and a split.
create or replace function public.sync_settings(p_household uuid, p_changes jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_change jsonb;
  v_value jsonb;
begin
  if not private.is_member(p_household) then
    raise exception 'not_a_member';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'bad_changes';
  end if;

  if jsonb_array_length(p_changes) > 0 then
    -- Phones of one household take turns, so their changes cannot deadlock.
    perform 1 from public.households where id = p_household for no key update;
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    continue when jsonb_typeof(v_change -> 'at') is distinct from 'number';
    v_value := private.checked_setting(v_change ->> 'key', v_change -> 'value');
    continue when v_value is null and not coalesce(v_change -> 'value' = 'null'
      and v_change ->> 'key' ~ '^(benefit:[0-9a-f-]{36}|away:[^:\s]{1,20}(:[^:\s]{1,20})?|trip)$', false);
    insert into public.household_settings as old (household_id, key, value, set_at)
    -- A phone whose clock runs ahead must not win over everybody until that time comes.
    values (p_household, v_change ->> 'key', v_value, greatest(0, least((v_change ->> 'at')::numeric, v_now))::bigint)
    on conflict (household_id, key) do update set value = excluded.value, set_at = excluded.set_at
      where excluded.set_at >= old.set_at;
  end loop;

  return coalesce((
    select jsonb_agg(jsonb_build_object('key', key, 'value', value, 'at', set_at) order by key)
    from public.household_settings where household_id = p_household), '[]');
end;
$$;
