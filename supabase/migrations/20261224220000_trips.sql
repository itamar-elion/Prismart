-- Trips to a shop: where, when, what was bought and for how much. The types are Kept, Change and Answer in
-- mobile/src/trips/trips.ts. Prices are in agorot, and null is a price that isn't known.

create sequence private.trip_version;

create table public.trips (
  id uuid primary key,                 -- made on the phone, so that sending a trip twice adds one
  household_id uuid not null references public.households on delete cascade,
  shop jsonb not null,                 -- {"id": "<chain>:<store id>" or null, "chain": or null, "name"}
  started_at timestamptz not null,
  finished_at timestamptz,             -- null: still going on
  total jsonb,                         -- {"amount", "from": "estimate" or "receipt"}
  lines jsonb not null default '{}',   -- by item id: {"at", "line"}; a line that was taken back is null
  clock jsonb not null default '{}',   -- when each field was last changed, in milliseconds
  deleted boolean not null default false,
  version bigint not null              -- grows with every change, so that a phone asks only for what is new
);
create index trips_version on public.trips (household_id, version);

alter table public.trips enable row level security;
revoke all on public.trips from anon, authenticated;
grant select on public.trips to authenticated;
grant all on public.trips to service_role;
create policy "members may read" on public.trips for select to authenticated using (private.is_member(household_id));

create function private.is_number(p jsonb, p_min numeric, p_max numeric) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric between p_min and p_max else false end;
$$;

create function private.is_text(p jsonb, p_max int) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p) = 'string' and length(btrim(p #>> '{}')) between 1 and p_max, false);
$$;

-- A line with only what belongs in it, or SQL null when it makes no sense.
create function private.checked_trip_line(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  e jsonb := p -> 'expected';
  v_expected jsonb := 'null';
begin
  if not private.is_text(p -> 'name', 200) or not private.is_text(p -> 'category', 40)
    or not private.is_number(p -> 'quantity', 0.01, 9999) or not private.is_number(p -> 'tickedAt', 0, 1e14)
    or coalesce(p ->> 'priceFrom', '') not in ('estimate', 'receipt') then
    return null;
  end if;
  if private.is_text(e -> 'product', 300) and jsonb_typeof(e -> 'byWeight') = 'boolean'
    and private.is_number(e -> 'amount', 1, 1e8) and private.is_number(e -> 'unit', 0, 1e8)
    and private.is_number(e -> 'regular', 0, 1e8) and private.is_number(e -> 'price', 0, 1e8) then
    v_expected := jsonb_build_object('product', e -> 'product', 'byWeight', e -> 'byWeight', 'amount', e -> 'amount',
      'unit', e -> 'unit', 'regular', e -> 'regular', 'price', e -> 'price',
      'promo', case when private.is_text(e -> 'promo' -> 'id', 100) then jsonb_build_object('id', e -> 'promo' -> 'id',
        'text', left(coalesce(e -> 'promo' ->> 'text', ''), 300)) end);
  end if;
  return jsonb_build_object('name', p -> 'name', 'quantity', p -> 'quantity', 'category', p -> 'category',
    'tickedAt', p -> 'tickedAt', 'priceFrom', p -> 'priceFrom', 'expected', v_expected,
    'code', case when private.is_text(p -> 'code', 40) then p -> 'code' end,
    'price', case when private.is_number(p -> 'price', -1e8, 1e8) then p -> 'price' end);
end;
$$;

-- Applies the changes a phone collected, by the rules of sync_list, and returns the trips that changed since the version
-- in its first change. Every change to a household's trips waits for the one before it, so versions become visible in order
-- and none can be missed.
create function public.sync_trips(p_household uuid, p_changes jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_since bigint := 0;
  v_change jsonb;
  v_fields jsonb;
  v_field text;
  v_value jsonb;
  v_line jsonb;
  v_at bigint;
  v_id uuid;
  v_old public.trips;
  v_trip public.trips;
begin
  if not private.is_member(p_household) then
    raise exception 'not_a_member';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'bad_changes';
  end if;
  if private.is_number(p_changes -> 0 -> 'version', 0, 1e15) then
    v_since := (p_changes -> 0 ->> 'version')::numeric::bigint;
  end if;

  if jsonb_array_length(p_changes) > 1 or p_changes -> 0 ->> 'kind' is distinct from 'since' then
    perform 1 from public.households where id = p_household for no key update;
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    continue when jsonb_typeof(v_change -> 'at') is distinct from 'number';
    -- A phone whose clock runs ahead must not win over everybody until that time comes.
    v_at := greatest(0, least((v_change ->> 'at')::numeric, v_now))::bigint;

    if v_change ->> 'kind' = 'line' then
      continue when not pg_input_is_valid(coalesce(v_change ->> 'trip', ''), 'uuid')
        or not pg_input_is_valid(coalesce(v_change ->> 'id', ''), 'uuid');
      v_line := case when v_change -> 'line' = 'null' then 'null'::jsonb else private.checked_trip_line(v_change -> 'line') end;
      continue when v_line is null;
      select * into v_trip from public.trips where id = (v_change ->> 'trip')::uuid and household_id = p_household for update;
      continue when not found or v_at < coalesce((v_trip.lines -> (v_change ->> 'id') ->> 'at')::bigint, 0)
        or (not v_trip.lines ? (v_change ->> 'id') and (select count(*) from jsonb_object_keys(v_trip.lines)) >= 500);
      v_line := jsonb_build_object(v_change ->> 'id', jsonb_build_object('at', v_at, 'line', v_line));
      continue when v_trip.lines @> v_line and v_trip.lines -> (v_change ->> 'id') = v_line -> (v_change ->> 'id');
      update public.trips set lines = lines || v_line, version = nextval('private.trip_version') where id = v_trip.id;
      continue;
    end if;

    continue when v_change ->> 'kind' is distinct from 'trip'
      or jsonb_typeof(v_change -> 'fields') is distinct from 'object'
      or not pg_input_is_valid(coalesce(v_change ->> 'id', ''), 'uuid');
    v_id := (v_change ->> 'id')::uuid;
    v_fields := v_change -> 'fields';

    if private.is_text(v_fields -> 'shop' -> 'name', 120) and private.is_number(v_fields -> 'startedAt', 0, 1e14) then
      insert into public.trips (id, household_id, shop, started_at, version)
      values (v_id, p_household, '{}', to_timestamp(0), nextval('private.trip_version'))
      on conflict (id) do nothing;
    end if;
    -- A trip of another household is not found here, and is left alone.
    select * into v_old from public.trips where id = v_id and household_id = p_household for update;
    continue when not found;
    v_trip := v_old;

    for v_field, v_value in select key, value from jsonb_each(v_fields) loop
      continue when v_at < coalesce((v_trip.clock ->> v_field)::bigint, 0);
      case v_field
        when 'shop' then
          continue when not private.is_text(v_value -> 'name', 120);
          v_trip.shop := jsonb_build_object('name', btrim(v_value ->> 'name'),
            'id', case when private.is_text(v_value -> 'id', 60) then v_value -> 'id' end,
            'chain', case when private.is_text(v_value -> 'chain', 40) then v_value -> 'chain' end);
        when 'startedAt' then
          continue when not private.is_number(v_value, 0, 1e14);
          v_trip.started_at := to_timestamp(least((v_value #>> '{}')::numeric, v_now) / 1000.0);
        when 'finishedAt' then  -- the time in milliseconds, or null
          continue when v_value <> 'null' and not private.is_number(v_value, 0, 1e14);
          v_trip.finished_at := case when v_value <> 'null' then
            to_timestamp(least((v_value #>> '{}')::numeric, v_now) / 1000.0) end;
        when 'total' then
          continue when v_value <> 'null' and not (private.is_number(v_value -> 'amount', 0, 1e8)
            and coalesce(v_value ->> 'from', '') in ('estimate', 'receipt'));
          v_trip.total := case when v_value <> 'null' then
            jsonb_build_object('amount', v_value -> 'amount', 'from', v_value -> 'from') end;
        when 'deleted' then
          v_trip.deleted := v_value = 'true';
        else
          continue;
      end case;
      v_trip.clock := v_trip.clock || jsonb_build_object(v_field, v_at);
    end loop;

    update public.trips set shop = v_trip.shop, started_at = v_trip.started_at, finished_at = v_trip.finished_at,
      total = v_trip.total, deleted = v_trip.deleted, clock = v_trip.clock, version = nextval('private.trip_version')
    where id = v_id and v_old is distinct from v_trip;
  end loop;

  return jsonb_build_object(
    'version', greatest(v_since, (select max(version) from public.trips where household_id = p_household)),
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'shop', shop, 'startedAt', floor(extract(epoch from started_at) * 1000),
        'finishedAt', floor(extract(epoch from finished_at) * 1000), 'total', total, 'lines', lines, 'clock', clock,
        'deleted', deleted) order by version)
      from public.trips
      where household_id = p_household and version > v_since and (v_since > 0 or started_at > now() - interval '400 days')), '[]'));
end;
$$;

revoke execute on function private.is_number(jsonb, numeric, numeric), private.is_text(jsonb, int), private.checked_trip_line(jsonb)
  from public, anon, authenticated;
revoke execute on function public.sync_trips(uuid, jsonb) from public, anon;
grant execute on function public.sync_trips(uuid, jsonb) to authenticated;

-- A change here tells the household's other phones to call sync_trips.
alter publication supabase_realtime add table public.trips;
