-- The shared list. Everything belongs to a household, and only its members see it. Phones read with ordinary selects
-- and row level security, but write only through the functions below, which check the membership themselves.

create table public.households (
  id uuid primary key,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user on public.household_members (user_id);

create table public.invites (
  code_hash bytea primary key,         -- sha256: the code itself is shown once and never stored
  household_id uuid not null references public.households on delete cascade,
  created_by uuid not null references auth.users on delete cascade,
  expires_at timestamptz not null,
  used_by uuid references auth.users on delete set null,
  used_at timestamptz
);
create index invites_household on public.invites (household_id);

-- Where a household buys each category. No row: not asked yet.
create table public.category_places (
  household_id uuid not null references public.households on delete cascade,
  category text not null check (length(category) between 1 and 40),
  place text check (length(place) between 1 and 60),  -- null: the supermarket; otherwise always this shop
  set_at bigint not null,              -- when it was chosen on the phone, in milliseconds
  primary key (household_id, category)
);

create table public.items (
  id uuid primary key,                 -- made on the phone, so that sending an addition twice adds once
  household_id uuid not null references public.households on delete cascade,
  name text not null check (length(name) between 1 and 200),
  quantity numeric(8, 2) not null default 1 check (quantity > 0),
  category text not null default 'other' check (length(category) between 1 and 40),
  bought_at timestamptz,
  deleted_at timestamptz,              -- kept, so that a phone which was offline cannot bring the item back
  clock jsonb not null default '{}',   -- when each field was last changed, in milliseconds
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null
);
create index items_open on public.items (household_id) where deleted_at is null;

-- One row for each item that was bought. It outlives the item: it is the base for guessing what is about to run out.
create table public.purchases (
  item_id uuid primary key,
  household_id uuid not null references public.households on delete cascade,
  name text not null,
  quantity numeric(8, 2) not null,
  category text not null,
  place text,                          -- null: the supermarket
  bought_by uuid references auth.users on delete set null,
  bought_at timestamptz not null
);
create index purchases_household on public.purchases (household_id, bought_at);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.invites enable row level security;
alter table public.category_places enable row level security;
alter table public.items enable row level security;
alter table public.purchases enable row level security;

-- Supabase grants everything on new tables to both roles, so take it all back first.
revoke all on public.households, public.household_members, public.invites, public.category_places, public.items,
  public.purchases from anon, authenticated;
grant select on public.households, public.household_members, public.category_places, public.items, public.purchases
  to authenticated;
grant all on public.households, public.household_members, public.invites, public.category_places, public.items,
  public.purchases to service_role;

-- Outside the API, and security definer so that the policy on household_members does not call itself.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.is_member(p_household uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members where household_id = p_household and user_id = (select auth.uid())
  );
$$;
revoke execute on function private.is_member(uuid) from public;
grant execute on function private.is_member(uuid) to authenticated;

create policy "members may read" on public.households for select to authenticated using (private.is_member(id));
create policy "members may read" on public.household_members for select to authenticated
  using (private.is_member(household_id));
create policy "members may read" on public.category_places for select to authenticated
  using (private.is_member(household_id));
create policy "members may read" on public.items for select to authenticated using (private.is_member(household_id));
create policy "members may read" on public.purchases for select to authenticated
  using (private.is_member(household_id));
-- invites has no policy on purpose: nobody reads it through the API.

create function private.record_purchase() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.bought_at is null then
    delete from public.purchases where item_id = new.id;
    return null;
  end if;
  insert into public.purchases (item_id, household_id, name, quantity, category, place, bought_by, bought_at)
  values (new.id, new.household_id, new.name, new.quantity, new.category,
    (select place from public.category_places where household_id = new.household_id and category = new.category),
    auth.uid(), new.bought_at)
  on conflict (item_id) do update
    set name = excluded.name, quantity = excluded.quantity, category = excluded.category,
      bought_at = excluded.bought_at;
  return null;
end;
$$;
revoke execute on function private.record_purchase() from public;

create trigger record_purchase after insert or update of name, quantity, category, bought_at on public.items
  for each row execute function private.record_purchase();

-- The phone makes the id, so a repeated call does not open a second household.
create function public.create_household(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  insert into public.households (id, created_by) values (p_id, auth.uid()) on conflict (id) do nothing;
  if found then
    insert into public.household_members (household_id, user_id) values (p_id, auth.uid());
  elsif not private.is_member(p_id) then
    raise exception 'not_a_member';
  end if;
  return p_id;
end;
$$;

-- Ten characters from an alphabet of 32 without look-alikes: 50 random bits, good for two days and one person.
create function public.create_invite(p_household uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_random bytea := uuid_send(gen_random_uuid());
  v_expires timestamptz := now() + interval '48 hours';
  v_code text;
begin
  if not private.is_member(p_household) then
    raise exception 'not_a_member';
  end if;
  -- Bytes 6 and 8 of a random uuid are partly fixed, so they are skipped.
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(v_random, b) & 31) + 1, 1), '')
  into v_code from unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) as b;
  insert into public.invites (code_hash, household_id, created_by, expires_at)
  values (sha256(convert_to(v_code, 'UTF8')), p_household, auth.uid(), v_expires);
  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end;
$$;

create function public.join_household(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g');
  v_invite public.invites;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  -- The lock makes two people who send the same code at once take turns.
  select * into v_invite from public.invites where code_hash = sha256(convert_to(v_code, 'UTF8')) for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  -- Already inside: the code stays unused, and repeating a call whose answer was lost is harmless.
  if private.is_member(v_invite.household_id) then
    return v_invite.household_id;
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite_used';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;
  update public.invites set used_by = auth.uid(), used_at = now() where code_hash = v_invite.code_hash;
  insert into public.household_members (household_id, user_id) values (v_invite.household_id, auth.uid());
  return v_invite.household_id;
end;
$$;

-- Applies the changes a phone collected and returns the whole list. A phone may send the same changes twice when an
-- answer is lost, or send them hours late, so each field keeps the time it was changed, and an older change never
-- replaces a newer one. A change that makes no sense is skipped rather than refused: refusing would leave it at the
-- head of the phone's queue forever. The types are Change and Snapshot in mobile/src/list/list.ts.
create function public.sync_list(p_household uuid, p_changes jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_change jsonb;
  v_fields jsonb;
  v_field text;
  v_value jsonb;
  v_at bigint;
  v_id uuid;
  v_item public.items;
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
    -- A phone whose clock runs ahead must not win over everybody until that time comes.
    v_at := least((v_change ->> 'at')::numeric, v_now)::bigint;

    if v_change ->> 'kind' = 'place' then
      continue when coalesce(length(v_change ->> 'category'), 0) not between 1 and 40;
      insert into public.category_places as old (household_id, category, place, set_at)
      values (p_household, v_change ->> 'category', nullif(left(btrim(v_change ->> 'place'), 60), ''), v_at)
      on conflict (household_id, category) do update set place = excluded.place, set_at = excluded.set_at
        where excluded.set_at >= old.set_at;
      continue;
    end if;

    continue when v_change ->> 'kind' is distinct from 'item'
      or jsonb_typeof(v_change -> 'fields') is distinct from 'object'
      or not pg_input_is_valid(coalesce(v_change ->> 'id', ''), 'uuid');
    v_id := (v_change ->> 'id')::uuid;
    v_fields := v_change -> 'fields';

    if btrim(coalesce(v_fields ->> 'name', '')) <> '' then
      insert into public.items (id, household_id, name, created_by, created_at)
      values (v_id, p_household, left(btrim(v_fields ->> 'name'), 200), auth.uid(), to_timestamp(v_at / 1000.0))
      on conflict (id) do nothing;
    end if;
    -- An id that belongs to another household is not found here, and is left alone.
    select * into v_item from public.items where id = v_id and household_id = p_household for update;
    continue when not found;

    for v_field, v_value in select key, value from jsonb_each(v_fields) loop
      continue when v_at < coalesce((v_item.clock ->> v_field)::bigint, 0);
      case v_field
        when 'name' then
          continue when btrim(coalesce(v_value #>> '{}', '')) = '';
          v_item.name := left(btrim(v_value #>> '{}'), 200);
        when 'quantity' then
          continue when jsonb_typeof(v_value) <> 'number';
          v_item.quantity := greatest(0.01, least(9999, (v_value #>> '{}')::numeric));
        when 'category' then
          continue when coalesce(length(v_value #>> '{}'), 0) not between 1 and 40;
          v_item.category := v_value #>> '{}';
        when 'bought' then  -- the time in milliseconds, or null
          continue when jsonb_typeof(v_value) not in ('number', 'null');
          v_item.bought_at := case when v_value <> 'null' then
            to_timestamp(least((v_value #>> '{}')::numeric, v_now) / 1000.0) end;
        when 'deleted' then
          v_item.deleted_at := case when v_value = 'true' then to_timestamp(v_at / 1000.0) end;
        else
          continue;
      end case;
      v_item.clock := v_item.clock || jsonb_build_object(v_field, v_at);
    end loop;

    update public.items set name = v_item.name, quantity = v_item.quantity, category = v_item.category,
      bought_at = v_item.bought_at, deleted_at = v_item.deleted_at, clock = v_item.clock
    where id = v_id and (name, quantity, category, bought_at, deleted_at, clock) is distinct from
      (v_item.name, v_item.quantity, v_item.category, v_item.bought_at, v_item.deleted_at, v_item.clock);
  end loop;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'quantity', quantity, 'category', category,
        'bought', floor(extract(epoch from bought_at) * 1000), 'created', floor(extract(epoch from created_at) * 1000),
        'clock', clock) order by created_at, id)
      from public.items where household_id = p_household and deleted_at is null), '[]'),
    'places', coalesce((
      select jsonb_agg(jsonb_build_object('category', category, 'place', place, 'at', set_at) order by category)
      from public.category_places where household_id = p_household), '[]'));
end;
$$;

revoke execute on function public.create_household(uuid), public.create_invite(uuid), public.join_household(text),
  public.sync_list(uuid, jsonb) from public, anon;
grant execute on function public.create_household(uuid), public.create_invite(uuid), public.join_household(text),
  public.sync_list(uuid, jsonb) to authenticated;

-- A change here tells the household's other phones to call sync_list. Row level security applies to these too.
alter publication supabase_realtime add table public.items, public.category_places;
