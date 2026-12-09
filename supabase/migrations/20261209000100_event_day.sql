-- Slice 6.7: event day. Check-in, undo, closeout (no-shows) and roster
-- exports (02 §5.1, §8.3, spec §15).

-- Closeout happens once per event.
alter table public.events
  add column closed_out_at timestamptz,
  add column closed_out_by uuid references public.staff_users (id) on delete set null;

-- Generated roster files (PDF roster, CSV summary). The file lives in the
-- private roster-exports bucket; the daily job deletes both after 30 days.
create table public.roster_exports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('roster_pdf', 'summary_csv')),
  -- Which optional fields the file holds (e.g. {contact}), for the audit trail.
  fields text[] not null default '{}',
  storage_path text not null unique,
  file_name text not null,
  byte_size integer not null check (byte_size >= 0),
  created_by uuid references public.staff_users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index roster_exports_event_idx on public.roster_exports (event_id, created_at desc);
create index roster_exports_expires_idx on public.roster_exports (expires_at);
alter table public.roster_exports enable row level security;
alter table public.roster_exports force row level security;
revoke all on public.roster_exports from anon, authenticated;

insert into storage.buckets (id, name, public)
  values ('roster-exports', 'roster-exports', false)
  on conflict (id) do nothing;

/*
 * Check one confirmed person in. Raises:
 *   not_found, closed_out (the event was closed), already_checked_in,
 *   not_confirmed (any other status).
 */
create or replace function public.check_in_registration(p_registration uuid, p_staff uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_event uuid;
  v_closed timestamptz;
  v_at timestamptz;
begin
  select r.status, r.event_id, e.closed_out_at into v_status, v_event, v_closed
    from public.volunteer_registrations r join public.events e on e.id = r.event_id
    where r.id = p_registration
    for update of r;
  if not found then raise exception 'not_found'; end if;
  if v_closed is not null then raise exception 'closed_out'; end if;
  if v_status = 'checked_in' then raise exception 'already_checked_in'; end if;
  if v_status <> 'confirmed' then raise exception 'not_confirmed'; end if;

  perform public.set_registration_status(p_registration, 'confirmed', 'checked_in', 'staff', p_staff, null);
  insert into public.check_ins (registration_id, checked_in_by) values (p_registration, p_staff)
    returning checked_in_at into v_at;
  return jsonb_build_object('event_id', v_event, 'checked_in_at', v_at);
end;
$$;

/*
 * Undo a check-in (the five-second Undo, with room for a slow network).
 * Only the person who checked them in, within two minutes, before closeout.
 * Raises: not_found, closed_out, not_checked_in, undo_expired.
 */
create or replace function public.undo_check_in(p_registration uuid, p_staff uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
  v_closed timestamptz;
  v_check public.check_ins;
begin
  select r.status, e.closed_out_at into v_status, v_closed
    from public.volunteer_registrations r join public.events e on e.id = r.event_id
    where r.id = p_registration
    for update of r;
  if not found then raise exception 'not_found'; end if;
  if v_closed is not null then raise exception 'closed_out'; end if;
  if v_status <> 'checked_in' then raise exception 'not_checked_in'; end if;
  select * into v_check from public.check_ins where registration_id = p_registration;
  if v_check.checked_in_by is distinct from p_staff or v_check.checked_in_at < now() - interval '2 minutes' then
    raise exception 'undo_expired';
  end if;

  delete from public.check_ins where registration_id = p_registration;
  perform public.set_registration_status(p_registration, 'checked_in', 'confirmed', 'staff', p_staff, 'Check-in undone');
  return jsonb_build_object('registration_id', p_registration);
end;
$$;

/*
 * Close out an event once it has started: everyone still confirmed becomes a
 * no-show, and the totals are returned. Raises: not_found, not_started,
 * already_closed.
 */
create or replace function public.close_out_event(p_event uuid, p_staff uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events;
  v_reg uuid;
  v_no_shows integer := 0;
begin
  select * into v_event from public.events where id = p_event for update;
  if not found then raise exception 'not_found'; end if;
  if v_event.closed_out_at is not null then raise exception 'already_closed'; end if;
  if v_event.starts_at > now() then raise exception 'not_started'; end if;

  for v_reg in
    select id from public.volunteer_registrations where event_id = p_event and status = 'confirmed' for update
  loop
    perform public.set_registration_status(v_reg, 'confirmed', 'no_show', 'staff', p_staff, 'Closeout');
    v_no_shows := v_no_shows + 1;
  end loop;

  update public.events set closed_out_at = now(), closed_out_by = p_staff, updated_at = now() where id = p_event;

  return jsonb_build_object(
    'no_shows', v_no_shows,
    'checked_in', (select count(*) from public.volunteer_registrations where event_id = p_event and status = 'checked_in'),
    'cancelled', (select count(*) from public.volunteer_registrations where event_id = p_event and status = 'cancelled'),
    'removed_at_cutoff', (select count(*) from public.volunteer_registrations where event_id = p_event and status = 'removed_at_cutoff')
  );
end;
$$;

revoke execute on function public.check_in_registration(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.undo_check_in(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.close_out_event(uuid, uuid) from public, anon, authenticated;
grant execute on function public.check_in_registration(uuid, uuid) to service_role;
grant execute on function public.undo_check_in(uuid, uuid) to service_role;
grant execute on function public.close_out_event(uuid, uuid) to service_role;
