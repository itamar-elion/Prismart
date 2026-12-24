-- What a household set for itself, one row for each choice. No row: the default, which only the app knows. The keys and
-- their values are the Values type in mobile/src/settings/settings.ts.

create table public.household_settings (
  household_id uuid not null references public.households on delete cascade,
  key text not null check (length(key) between 1 and 60),
  value jsonb,                         -- null: a benefit that was removed, kept so that a late change can't bring it back
  set_at bigint not null,              -- when it was chosen on the phone, in milliseconds
  primary key (household_id, key)
);

alter table public.household_settings enable row level security;
revoke all on public.household_settings from anon, authenticated;
grant select on public.household_settings to authenticated;
grant all on public.household_settings to service_role;
create policy "members may read" on public.household_settings for select to authenticated
  using (private.is_member(household_id));

-- A number above zero and up to p_max, to the agora. Null for anything else.
create function private.checked_number(p jsonb, p_max numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'number' and round((p #>> '{}')::numeric, 2) > 0 and (p #>> '{}')::numeric <= p_max
    then round((p #>> '{}')::numeric, 2) end;
$$;

-- The value with only what belongs in it, or null when it makes no sense.
create function private.checked_setting(p_key text, p jsonb) returns jsonb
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
    when p_key ~ '^benefit:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      v_percent := private.checked_number(p -> 'off' -> 'percent', 100);
      v_amount := private.checked_number(p -> 'off' -> 'amount', 10000);
      if jsonb_typeof(p -> 'chain') is distinct from 'string' or length(p ->> 'chain') not between 1 and 40
        or coalesce(p ->> 'shownOn', '') not in ('receipt', 'card')
        or (v_percent is null) = (v_amount is null)
        or p ->> 'cap' is not null and private.checked_number(p -> 'cap', 10000) is null then
        return null;
      end if;
      return jsonb_build_object('chain', p ->> 'chain', 'shownOn', p ->> 'shownOn',
        'off', case when v_percent is null then jsonb_build_object('amount', v_amount)
          else jsonb_build_object('percent', v_percent) end,
        'cap', private.checked_number(p -> 'cap', 10000));
    else
      return null;
  end case;
end;
$$;
revoke execute on function private.checked_number(jsonb, numeric), private.checked_setting(text, jsonb)
  from public, anon, authenticated;

-- Applies the choices a phone collected and returns all of them, by the rules of sync_list: the latest wins for each
-- key, whatever order they arrive in, and what makes no sense is skipped so that it can't block the phone's queue.
create function public.sync_settings(p_household uuid, p_changes jsonb default '[]') returns jsonb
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
    -- Only a benefit can be removed.
    continue when v_value is null and not coalesce(
      v_change -> 'value' = 'null' and v_change ->> 'key' ~ '^benefit:[0-9a-f-]{36}$', false);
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
revoke execute on function public.sync_settings(uuid, jsonb) from public, anon;
grant execute on function public.sync_settings(uuid, jsonb) to authenticated;

-- A change here tells the household's other phones to call sync_settings.
alter publication supabase_realtime add table public.household_settings;
