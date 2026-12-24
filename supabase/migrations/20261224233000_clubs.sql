-- Promotions for members of a club or holders of a chain's card.

-- As it was, and now it also sends the promotions that are for some people only, apart from the others: `clubPromos`, each
-- with its `clubs` as the chain wrote them. The phone counts those the household said it can use. A version of the app
-- that doesn't know them reads `promos` as before. A promotion that doesn't say who it is for ('?') is not sent.
create or replace function public.prices_for(p_wanted jsonb) returns jsonb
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
    select s.chain, p.id, p.description, p.starts, p.ends, p.min_basket, p.offer, p.codes, p.clubs,
      array_agg(s.id order by s.id) as branches,
      row_number() over () as row
    from shops s join public.promotions p on p.branch_id = s.id
    where s.fresh and '?' <> all (p.clubs) and (p.starts is null or p.starts <= v_now) and p.ends >= v_now
      and p.codes && (select array_agg(distinct code) from wanted)
    group by s.chain, p.id, p.description, p.starts, p.ends, p.min_basket, p.offer, p.codes, p.clubs
  ), listed as (
    select r.row, array_agg(w.n order by w.n) as products
    from running r cross join unnest(r.codes) as c(code) join wanted w on w.chain = r.chain and w.code = c.code
    group by r.row
  ), sent as (
    select r.clubs, jsonb_build_object('branches', r.branches, 'id', r.id, 'description', r.description,
        'starts', to_char(r.starts, 'YYYY-MM-DD"T"HH24:MI'), 'ends', to_char(r.ends, 'YYYY-MM-DD"T"HH24:MI'),
        'minBasket', r.min_basket, 'products', l.products, 'offer', r.offer) as promo,
      row_number() over (order by r.chain, r.id, r.branches) as place
    from running r join listed l using (row)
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
    'promos', coalesce((select jsonb_agg(promo order by place) from sent where clubs = '{}'), '[]'),
    'clubPromos', coalesce((
      select jsonb_agg(promo || jsonb_build_object('clubs', to_jsonb(clubs)) order by place) from sent where clubs <> '{}'), '[]'))
  into v_answer;
  return v_answer;
end;
$$;

-- As it was, and one more thing a household can set.
--   club:<id>      true: the household is in this club or has this card. The ids are in mobile/src/shop/clubs.ts
create or replace function private.checked_setting(p_key text, p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_percent numeric;
  v_amount numeric;
begin
  case
    when p_key = 'kosher' then
      return case when p in ('"any"', '"kosher"', '"mehadrin"') then p end;
    when p_key = 'secondStop' or p_key ~ '^club:[a-z-]{1,40}$' then
      return case when jsonb_typeof(p) = 'boolean' then p end;
    when p_key = 'leastSaving' then
      return to_jsonb(private.checked_number(p, 10000));
    when p_key = 'budget' then
      return case when p = '0' then p else to_jsonb(private.checked_number(p, 100000)) end;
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
