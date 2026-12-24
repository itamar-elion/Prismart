-- Reading receipts costs money, so it is counted: for each person, and for everybody together.
create table private.receipt_reads (
  day date not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  reads int not null default 0,
  primary key (day, user_id)
);
revoke all on private.receipt_reads from anon, authenticated;

create function public.count_receipt_read() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  if not exists (select 1 from public.household_members where user_id = (select auth.uid())) then return 'not_a_member'; end if;
  -- Two readings at once wait for each other, or both could take the last place.
  perform pg_advisory_xact_lock(hashtext('receipt_reads'));
  if coalesce((select reads from private.receipt_reads where day = v_day and user_id = (select auth.uid())), 0) >= 15
    or coalesce((select sum(reads) from private.receipt_reads where day = v_day), 0) >= 60 then
    return 'limit';
  end if;
  insert into private.receipt_reads as r (day, user_id, reads) values (v_day, (select auth.uid()), 1)
    on conflict (day, user_id) do update set reads = r.reads + 1;
  delete from private.receipt_reads where day < v_day - 30;
  return 'ok';
end;
$$;
revoke execute on function public.count_receipt_read() from public, anon;
grant execute on function public.count_receipt_read() to authenticated;

-- A line of a trip also keeps how the receipt names it, and why what was paid is not what was expected.
alter function private.checked_trip_line(jsonb) rename to checked_trip_line_basics;
create function private.checked_trip_line(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select private.checked_trip_line_basics(p)
    || jsonb_build_object(
      'printed', case when private.is_text(p -> 'printed', 200) then p -> 'printed' end,
      'gap', case when p ->> 'gap' in ('ask', 'other', 'product', 'promo', 'price') then p -> 'gap' end);
$$;
revoke execute on function private.checked_trip_line(jsonb) from public;
