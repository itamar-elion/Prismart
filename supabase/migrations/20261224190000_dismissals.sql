-- "Still have some": the answers to a guess that something is about to run out, shared so that one person's answer
-- quiets the question for the whole household. The guess itself is made on the phone, from public.purchases.

create table public.dismissals (
  id uuid primary key,                 -- made on the phone, so that sending an answer twice records it once
  household_id uuid not null references public.households on delete cascade,
  name text not null check (length(name) between 1 and 200),
  dismissed_at timestamptz not null,
  dismissed_by uuid references auth.users on delete set null
);
create index dismissals_household on public.dismissals (household_id, dismissed_at);

alter table public.dismissals enable row level security;
revoke all on public.dismissals from anon, authenticated;
grant select on public.dismissals to authenticated;
grant all on public.dismissals to service_role;

create policy "members may read" on public.dismissals for select to authenticated
  using (private.is_member(household_id));

-- Records the answers a phone collected, takes back the undone ones, and returns those that may still matter. Like
-- sync_list it may be sent the same changes twice, and skips what makes no sense. The type is Change in
-- mobile/src/runout/history.ts.
create function public.sync_dismissals(p_household uuid, p_changes jsonb default '[]') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  v_change jsonb;
  v_name text;
begin
  if not private.is_member(p_household) then
    raise exception 'not_a_member';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'bad_changes';
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    continue when jsonb_typeof(v_change) <> 'object'
      or not pg_input_is_valid(coalesce(v_change ->> 'id', ''), 'uuid');
    if v_change -> 'undone' = 'true' then
      delete from public.dismissals where id = (v_change ->> 'id')::uuid and household_id = p_household;
      continue;
    end if;
    v_name := left(btrim(coalesce(v_change ->> 'name', '')), 200);
    continue when v_name = '' or jsonb_typeof(v_change -> 'at') is distinct from 'number';
    insert into public.dismissals (id, household_id, name, dismissed_at, dismissed_by)
    values ((v_change ->> 'id')::uuid, p_household, v_name,
      -- A phone whose clock runs ahead must not quiet a product until that time comes.
      to_timestamp(greatest(0, least((v_change ->> 'at')::numeric, v_now)) / 1000.0), auth.uid())
    on conflict (id) do nothing;
  end loop;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'name', name,
      'at', floor(extract(epoch from dismissed_at) * 1000)) order by dismissed_at, id)
    from public.dismissals
    where household_id = p_household and dismissed_at > now() - interval '400 days'), '[]');
end;
$$;
revoke execute on function public.sync_dismissals(uuid, jsonb) from public, anon;
grant execute on function public.sync_dismissals(uuid, jsonb) to authenticated;
