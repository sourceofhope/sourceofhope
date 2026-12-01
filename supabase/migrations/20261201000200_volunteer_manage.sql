-- Slice 6.2: changing a sign-up from an emailed link, safely.

-- Move one person to other shifts of the same event. The event row is locked
-- like a new sign-up, and the person's own current places don't count
-- against them, so a shift is never oversold.
create or replace function public.change_registration_shifts(p_registration uuid, p_shift_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event uuid;
  v_shift uuid;
  v_capacity integer;
  v_taken integer;
begin
  select event_id into v_event from public.volunteer_registrations
    where id = p_registration and status in ('incomplete', 'awaiting_agreement', 'confirmed');
  if v_event is null then
    raise exception 'not_changeable' using errcode = 'P0001';
  end if;
  if coalesce(array_length(p_shift_ids, 1), 0) = 0 then
    raise exception 'needs_shift' using errcode = 'P0001';
  end if;
  perform 1 from public.events where id = v_event for update;

  foreach v_shift in array p_shift_ids loop
    select capacity into v_capacity from public.event_shifts where id = v_shift and event_id = v_event;
    if not found then
      raise exception 'unknown_shift:%', v_shift using errcode = 'P0001';
    end if;
    select count(*) into v_taken
      from public.registration_shifts rs
      join public.volunteer_registrations vr on vr.id = rs.registration_id
      where rs.shift_id = v_shift and rs.registration_id <> p_registration
        and vr.status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in');
    if v_taken + 1 > v_capacity then
      raise exception 'shift_full:%', v_shift using errcode = 'P0001';
    end if;
  end loop;

  delete from public.registration_shifts where registration_id = p_registration and shift_id <> all (p_shift_ids);
  insert into public.registration_shifts (registration_id, shift_id, event_id)
    select p_registration, s, v_event from unnest(p_shift_ids) s
    on conflict (registration_id, shift_id) do nothing;
end;
$$;

-- A status change and its history row, together (02 §5.1: every transition
-- writes registration_status_history). Which transitions are allowed is
-- decided by the application (src/lib/volunteer/registration.ts).
create or replace function public.set_registration_status(p_registration uuid, p_from text, p_to text, p_actor_kind text, p_actor_staff uuid, p_reason text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.volunteer_registrations set status = p_to, updated_at = now()
    where id = p_registration and status = p_from;
  if not found then
    return false;
  end if;
  insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, actor_staff_id, reason)
    values (p_registration, p_from, p_to, p_actor_kind, p_actor_staff, p_reason);
  return true;
end;
$$;

revoke execute on function public.change_registration_shifts(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.set_registration_status(uuid, text, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.change_registration_shifts(uuid, uuid[]) to service_role;
grant execute on function public.set_registration_status(uuid, text, text, text, uuid, text) to service_role;
