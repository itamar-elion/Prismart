-- One more thing a household can set: `budget`, for a month, in shekels. 0 takes it back.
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
