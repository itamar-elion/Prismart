-- Which real product a household means by a name on its list: a search over what the chains sell, and the answers.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- The words of a name as they are compared: no vowel points or geresh, plain final letters, one yod or vav for two, a
-- percent sign after its number, and numbers apart from letters. The same as `plain` in packages/match/src/words.ts.
create function public.plain_words(p_text text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    replace(replace(translate(regexp_replace(lower(p_text collate "C"),
      '[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7''"`´׳״’‘”“]', '', 'g'), 'ךםןףץ', 'כמנפצ'), 'יי', 'י'), 'וו', 'ו'),
    '(?<!\d\s?)%\s*(\d+(\.\d+)?)', '\1% ', 'g'),
    '(\d)\s+%', '\1%', 'g'),
    '([\d%])([a-zא-ת])', '\1 \2', 'g'),
    '([a-zא-ת])(\d)', '\1 \2', 'g'),
    '[^0-9a-zא-ת%.]+|\.(?!\d)|(?<!\d)\.|(?<!\d)%', ' ', 'g'),
    ' +', ' ', 'g'))
$$;

-- With a space on both sides, so that ' חלב ' finds the word and not a part of one.
alter table public.products add column search text not null
  generated always as (' ' || public.plain_words(name) || ' ') stored;
create index products_search on public.products using gin (search extensions.gin_trgm_ops);

-- Products whose names hold every term. A term is a list of ways to say one thing: [["עגבניות","עגבניה"],["שרי"]].
-- A product with a barcode is one row for all the chains. Codes of a single chain (produce, meat, bakery, private
-- labels) are one row for each name, with the codes by chain. Up to p_limit rows of each of the two, those that begin
-- with the first term and are sold by the most chains first; packages/match does the finer ordering. Only what some
-- branch sells today is returned. When no name holds the terms, similar ones are, for a word that was mistyped.
create function public.search_products(p_terms jsonb, p_limit integer default 60)
returns table (barcode text, codes jsonb, name text, manufacturer text, quantity numeric, unit text, weighted boolean,
  chains integer, branches integer, price_from numeric, price_to numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_term jsonb;
  v_where text := '';
  v_first text[];
  v_words text[];
  v_all text := '';
  v_rank text;
  v_limit integer := least(greatest(coalesce(p_limit, 60), 1), 100);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if jsonb_typeof(p_terms) is distinct from 'array' or jsonb_array_length(p_terms) not between 1 and 8
    or length(p_terms::text) > 4000 then
    return;
  end if;
  for v_term in select value from jsonb_array_elements(p_terms) loop
    continue when jsonb_typeof(v_term) <> 'array';
    select array_agg(w) into v_words
    from (select public.plain_words(value) as w from jsonb_array_elements_text(v_term)) as words where w <> '';
    continue when v_words is null;
    v_where := v_where || format(' and p.search like any (%L::text[])',
      (select array_agg('% ' || replace(w, '%', '\%') || ' %') from unnest(v_words) as w));
    v_all := v_all || ' ' || v_words[1];
    v_first := coalesce(v_first, (select array_agg(' ' || replace(w, '%', '\%') || ' %') from unnest(v_words) as w));
  end loop;
  if v_first is null then
    return;
  end if;
  v_rank := format('bool_or(p.search like any (%L::text[])) desc, count(distinct p.chain) desc, min(length(p.search)), min(p.search)', v_first);

  for i in 1..2 loop
    return query execute format($q$
      with found as (
        (select p.barcode, p.weighted, array_agg(p.chain || ' ' || p.code) as keys, row_number() over (order by %2$s) as rank
         from public.products p where p.barcode is not null %1$s
         group by p.barcode, p.weighted order by rank limit %3$s)
        union all
        (select null, p.weighted, array_agg(p.chain || ' ' || p.code), row_number() over (order by %2$s) as rank
         from public.products p where p.barcode is null %1$s
         group by p.search, p.weighted order by rank limit %3$s)
      ), members as (
        select f.rank, f.barcode as shared, p.*, p.search like any (%4$L::text[]) as starts
        from found f join public.products p on p.barcode = f.barcode and p.weighted = f.weighted
        union all
        select f.rank, null, p.*, p.search like any (%4$L::text[])
        from found f cross join unnest(f.keys) as k
        join public.products p on p.chain = split_part(k, ' ', 1) and p.code = substr(k, strpos(k, ' ') + 1)
        where f.barcode is null
      ), priced as (
        select m.*, s.branches, s.low, s.high, count(*) over (partition by m.rank, m.shared, m.weighted, m.name) as said
        from members m cross join lateral (
          select count(*) as branches, min(r.price) as low, max(r.price) as high
          from public.branches b join public.prices r on r.branch_id = b.id and r.code = m.code
          where b.chain = m.chain
        ) as s
        where s.branches > 0
      )
      select x.shared, case when x.shared is null then
          (select jsonb_object_agg(c.chain, c.codes) from (
            select y.chain, jsonb_agg(y.code order by y.code) as codes from priced y
            where y.shared is null and y.rank = x.rank group by y.chain) as c) end,
        (array_agg(x.name order by x.starts desc, x.said desc, length(x.name), x.name))[1],
        coalesce(mode() within group (order by x.manufacturer) filter (where x.manufacturer <> ''), ''),
        mode() within group (order by x.quantity), mode() within group (order by x.unit), x.weighted,
        count(distinct x.chain)::integer, sum(x.branches)::integer, min(x.low), max(x.high)
      from priced x group by x.shared, x.rank, x.weighted order by x.shared is null, x.rank
    $q$, v_where, v_rank, v_limit, v_first);
    exit when found;
    v_where := format(' and p.search operator(extensions.%%>) %L', btrim(v_all));
    v_rank := format('max(extensions.word_similarity(%L, p.search)) desc, count(distinct p.chain) desc, min(p.search)', btrim(v_all));
  end loop;
end;
$$;

revoke execute on function public.search_products(jsonb, integer) from public, anon;
grant execute on function public.search_products(jsonb, integer) to authenticated;

-- What a name on the list means in this household. `name` is itemKey(...) in packages/match/src/names.ts.
create table public.matches (
  household_id uuid not null references public.households on delete cascade,
  name text not null check (length(name) between 1 and 200),
  choice jsonb,                        -- the Choice type in packages/match/src/types.ts; null: "not now"
  set_at bigint not null,              -- when it was chosen on the phone, in milliseconds
  primary key (household_id, name)
);
alter table public.matches enable row level security;
revoke all on public.matches from anon, authenticated;
grant select on public.matches to authenticated;
grant all on public.matches to service_role;
create policy "members may read" on public.matches for select to authenticated using (private.is_member(household_id));

-- The choice with only the fields it should have, or null when it makes no sense.
create function private.checked_choice(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_codes integer;
begin
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 20000
    or coalesce(length(btrim(p ->> 'label')), 0) not between 1 and 200
    or jsonb_typeof(p -> 'anyBrand') is distinct from 'boolean' or jsonb_typeof(p -> 'byWeight') is distinct from 'boolean'
    or jsonb_typeof(p -> 'barcodes') is distinct from 'array' or jsonb_typeof(p -> 'chainCodes') is distinct from 'object' then
    return null;
  end if;
  if exists (select from jsonb_array_elements(p -> 'barcodes') as b where jsonb_typeof(b) <> 'string' or b #>> '{}' !~ '^\d{1,14}$')
    or exists (select from jsonb_each(p -> 'chainCodes') as c where jsonb_typeof(c.value) <> 'array' or length(c.key) > 40) then
    return null;
  end if;
  if exists (select from jsonb_each(p -> 'chainCodes') as c, jsonb_array_elements(c.value) as v
      where jsonb_typeof(v) <> 'string' or length(v #>> '{}') not between 1 and 40) then
    return null;
  end if;
  select count(*) into v_codes from jsonb_each(p -> 'chainCodes') as c, jsonb_array_elements(c.value);
  -- One barcode is exactly that product, so without "any brand" there is one and nothing else.
  if jsonb_array_length(p -> 'barcodes') + v_codes = 0
    or not (p -> 'anyBrand')::boolean and (jsonb_array_length(p -> 'barcodes') <> 1 or v_codes > 0) then
    return null;
  end if;
  return jsonb_build_object('label', btrim(p ->> 'label'), 'anyBrand', p -> 'anyBrand', 'byWeight', p -> 'byWeight',
    'barcodes', p -> 'barcodes', 'chainCodes', p -> 'chainCodes');
end;
$$;
revoke execute on function private.checked_choice(jsonb) from public;

-- sync_list learns one more kind of change. The function from before moves out of the API and still does the rest; it
-- checks the membership, the size of the request and the lock, and skips the changes it doesn't know.
alter function public.sync_list(uuid, jsonb) rename to sync_items;
alter function public.sync_items(uuid, jsonb) set schema private;
revoke execute on function private.sync_items(uuid, jsonb) from public, anon, authenticated;

create function public.sync_list(p_household uuid, p_changes jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_list jsonb := private.sync_items(p_household, p_changes);
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_change jsonb;
  v_choice jsonb;
begin
  for v_change in select value from jsonb_array_elements(p_changes) loop
    continue when v_change ->> 'kind' is distinct from 'match'
      or jsonb_typeof(v_change -> 'at') is distinct from 'number'
      or coalesce(length(v_change ->> 'name'), 0) not between 1 and 200;
    v_choice := private.checked_choice(v_change -> 'choice');
    continue when v_choice is null and v_change -> 'choice' is distinct from 'null'::jsonb;
    insert into public.matches as old (household_id, name, choice, set_at)
    values (p_household, v_change ->> 'name', v_choice, least((v_change ->> 'at')::numeric, v_now)::bigint)
    on conflict (household_id, name) do update set choice = excluded.choice, set_at = excluded.set_at
      where excluded.set_at >= old.set_at;
  end loop;

  return v_list || jsonb_build_object('matches', coalesce((
    select jsonb_agg(jsonb_build_object('name', name, 'choice', choice, 'at', set_at) order by name)
    from public.matches where household_id = p_household), '[]'));
end;
$$;
revoke execute on function public.sync_list(uuid, jsonb) from public, anon;
grant execute on function public.sync_list(uuid, jsonb) to authenticated;

alter publication supabase_realtime add table public.matches;
