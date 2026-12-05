-- Slice 6.5: Eventbrite intake (02 §5.6, ADR-0006). Our sign-up stays the
-- source of truth; an Eventbrite RSVP becomes an unfinished party whose
-- registrant gets a `finish` link to the normal flow.
--   * eventbrite_orders: every order seen, once, with what came of it, so
--     imports are idempotent and cancellations on Eventbrite become notes
--     for staff (never automatic cancellations here).
--   * import_eventbrite_order: matches or creates people and the party in
--     one transaction. Nothing is merged silently: the same email with a
--     different name creates a new person and an intake_review row.
--   * create_volunteer_party learns to finish an intake party instead of
--     creating a new one, keeping capacity, cutoff and duplicate checks in
--     one place.
--   * Email matches name citext's own equality operator: with an empty
--     search_path a bare `=` compares citext as text, case-sensitively,
--     which made "Ana@x.org" and "ana@x.org" different people.
-- Forward-only. Rollback note: drop the functions' intake branch and the
-- new table and columns.

alter table public.volunteer_parties
  add column intake_party_size integer check (intake_party_size between 1 and 10),
  add column intake_finished_at timestamptz;

alter table public.intake_review
  add column event_id uuid references public.events (id) on delete cascade,
  add column person_id uuid references public.people (id) on delete set null,
  add column reason text not null default 'same_email_different_name' check (reason in ('same_email_different_name')),
  add column resolved_at timestamptz;
create index intake_review_open_idx on public.intake_review (status, created_at) where status = 'open';

create table public.eventbrite_orders (
  order_id text primary key check (order_id ~ '^[0-9A-Za-z_-]{1,64}$'),
  event_id uuid not null references public.events (id) on delete cascade,
  party_id uuid references public.volunteer_parties (id) on delete set null,
  outcome text not null check (outcome in ('imported', 'already_registered', 'past_cutoff', 'unavailable')),
  ticket_count integer not null check (ticket_count >= 0),
  note text,
  -- Cancelled or refunded on Eventbrite: staff decide what to do here.
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index eventbrite_orders_event_idx on public.eventbrite_orders (event_id);
create index eventbrite_orders_cancelled_idx on public.eventbrite_orders (event_id) where cancelled_at is not null;

alter table public.eventbrite_orders enable row level security;
alter table public.eventbrite_orders force row level security;
revoke all on public.eventbrite_orders from anon, authenticated;
create trigger eventbrite_orders_updated_at before update on public.eventbrite_orders for each row execute function public.set_updated_at();

-- An exact name + email match reuses the person. Otherwise a new person is
-- created; anyone else with that email becomes a candidate for review.
create or replace function public.intake_match_person(p_first text, p_last text, p_email text, p_locale text, out person_id uuid, out candidates uuid[])
language plpgsql
security invoker
set search_path = ''
as $$
begin
  candidates := '{}';
  if nullif(p_email, '') is not null then
    select id into person_id from public.people
      where lower(first_name) = lower(p_first) and lower(last_name) = lower(p_last) and email operator(extensions.=) p_email::extensions.citext
      order by created_at limit 1;
    if person_id is not null then
      update public.people set last_activity_at = now() where id = person_id;
      return;
    end if;
    select coalesce(array_agg(id order by created_at), '{}') into candidates from public.people where email operator(extensions.=) p_email::extensions.citext;
  end if;
  insert into public.people (first_name, last_name, email, preferred_locale, last_activity_at)
  values (p_first, p_last, nullif(p_email, ''), coalesce(p_locale, 'en'), now())
  returning id into person_id;
end;
$$;

-- p: { event_id, order_id, ticket_count, buyer: {first_name, last_name, email, attendee_id},
--      attendees: [{attendee_id, first_name, last_name, email}] }  (attendees exclude the buyer's own ticket)
create or replace function public.import_eventbrite_order(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_order text := p->>'order_id';
  v_tickets integer := greatest(coalesce((p->>'ticket_count')::integer, 1), 1);
  v_buyer jsonb := p->'buyer';
  v_attendee jsonb;
  v_match record;
  v_party uuid;
  v_registration uuid;
  v_existing_party uuid;
  v_people integer := 1;
  v_reviews integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_note text;
begin
  select * into v_event from public.events where id = (p->>'event_id')::uuid for update;
  if not found then
    raise exception 'event_unavailable' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.eventbrite_orders where order_id = v_order) then
    return jsonb_build_object('status', 'known');
  end if;
  if v_event.status <> 'published' or v_event.ownership <> 'tsoh' then
    insert into public.eventbrite_orders (order_id, event_id, outcome, ticket_count) values (v_order, v_event.id, 'unavailable', v_tickets);
    return jsonb_build_object('status', 'unavailable');
  end if;
  if now() >= v_event.starts_at - v_event.cutoff_offset then
    insert into public.eventbrite_orders (order_id, event_id, outcome, ticket_count) values (v_order, v_event.id, 'past_cutoff', v_tickets);
    return jsonb_build_object('status', 'past_cutoff');
  end if;

  select * into v_match from public.intake_match_person(v_buyer->>'first_name', v_buyer->>'last_name', v_buyer->>'email', 'en');

  -- Already signed up here (say, in the Hub): note the order, change nothing.
  select party_id into v_existing_party from public.volunteer_registrations
    where event_id = v_event.id and person_id = v_match.person_id and status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in');
  if v_existing_party is not null then
    insert into public.eventbrite_orders (order_id, event_id, party_id, outcome, ticket_count)
    values (v_order, v_event.id, v_existing_party, 'already_registered', v_tickets);
    return jsonb_build_object('status', 'already_registered', 'party_id', v_existing_party);
  end if;

  if v_tickets > 10 then
    v_note := 'more than 10 tickets: groups over 10 go through the contact form';
  end if;

  insert into public.volunteer_parties (event_id, registrant_person_id, source, eventbrite_order_id, utm_source, intake_party_size)
  values (v_event.id, v_match.person_id, 'eventbrite_intake', v_order, 'eventbrite', least(v_tickets, 10))
  returning id into v_party;

  if cardinality(v_match.candidates) > 0 then
    insert into public.intake_review (source, external_ref, candidate_person_ids, event_id, person_id)
    values ('eventbrite_intake', v_order, v_match.candidates, v_event.id, v_match.person_id);
    v_reviews := v_reviews + 1;
  end if;

  -- A registration that had been cancelled is reused (one per person per event).
  insert into public.volunteer_registrations (party_id, event_id, person_id, status, eventbrite_attendee_id)
  values (v_party, v_event.id, v_match.person_id, 'incomplete', nullif(v_buyer->>'attendee_id', ''))
  on conflict (event_id, person_id) do update
    set party_id = excluded.party_id, status = 'incomplete', is_minor = false, guardian_person_id = null,
        eventbrite_attendee_id = excluded.eventbrite_attendee_id, exception_reason = null, updated_at = now()
  returning id into v_registration;
  delete from public.registration_shifts where registration_id = v_registration;
  insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, reason)
  values (v_registration, null, 'incomplete', 'system', 'imported from an Eventbrite RSVP');

  -- Named guests on the same order join the party, unfinished, without shifts yet.
  for v_attendee in select * from jsonb_array_elements(coalesce(p->'attendees', '[]'::jsonb)) loop
    exit when v_people >= 10;
    continue when nullif(trim(v_attendee->>'first_name'), '') is null or nullif(trim(v_attendee->>'last_name'), '') is null;
    select * into v_match from public.intake_match_person(v_attendee->>'first_name', v_attendee->>'last_name', v_attendee->>'email', 'en');
    if exists (select 1 from public.volunteer_registrations where event_id = v_event.id and person_id = v_match.person_id and status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in')) then
      v_skipped := v_skipped || to_jsonb(v_attendee->>'attendee_id');
      continue;
    end if;
    if cardinality(v_match.candidates) > 0 then
      insert into public.intake_review (source, external_ref, candidate_person_ids, event_id, person_id)
      values ('eventbrite_intake', v_order, v_match.candidates, v_event.id, v_match.person_id);
      v_reviews := v_reviews + 1;
    end if;
    insert into public.volunteer_registrations (party_id, event_id, person_id, status, eventbrite_attendee_id)
    values (v_party, v_event.id, v_match.person_id, 'incomplete', nullif(v_attendee->>'attendee_id', ''))
    on conflict (event_id, person_id) do update
      set party_id = excluded.party_id, status = 'incomplete', is_minor = false, guardian_person_id = null,
          eventbrite_attendee_id = excluded.eventbrite_attendee_id, exception_reason = null, updated_at = now()
    returning id into v_registration;
    delete from public.registration_shifts where registration_id = v_registration;
    insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, reason)
    values (v_registration, null, 'incomplete', 'system', 'imported from an Eventbrite RSVP');
    v_people := v_people + 1;
  end loop;

  insert into public.eventbrite_orders (order_id, event_id, party_id, outcome, ticket_count, note)
  values (v_order, v_event.id, v_party, 'imported', v_tickets, v_note);

  return jsonb_build_object('status', 'imported', 'party_id', v_party, 'people', v_people, 'reviews', v_reviews, 'skipped', v_skipped);
end;
$$;

-- Same as 20261201000100, plus: with p.intake_party_id, finish that
-- unfinished Eventbrite party instead of creating one. Members carrying a
-- registration_id keep their intake registration (and person); intake
-- registrations nobody kept are cancelled first, with history.
create or replace function public.create_volunteer_party(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_intake uuid := nullif(p->>'intake_party_id', '')::uuid;
  v_member jsonb;
  v_shift text;
  v_person uuid;
  v_guardian uuid;
  v_registrant uuid;
  v_party uuid;
  v_registration uuid;
  v_prev text;
  v_kept uuid[];
  v_old record;
  v_taken integer;
  v_capacity integer;
  v_requested integer;
  v_people jsonb := '{}'::jsonb;
  v_result jsonb := '[]'::jsonb;
begin
  select * into v_event from public.events where id = (p->>'event_id')::uuid for update;
  if not found or v_event.status <> 'published' then
    raise exception 'event_unavailable' using errcode = 'P0001';
  end if;
  if v_event.ownership <> 'tsoh' then
    raise exception 'event_unavailable' using errcode = 'P0001';
  end if;
  if now() >= v_event.starts_at - v_event.cutoff_offset then
    raise exception 'past_cutoff' using errcode = 'P0001';
  end if;

  if v_intake is not null then
    perform 1 from public.volunteer_parties
      where id = v_intake and event_id = v_event.id and source = 'eventbrite_intake' and intake_finished_at is null
      for update;
    if not found then
      raise exception 'intake_unavailable' using errcode = 'P0001';
    end if;
    select coalesce(array_agg((m->>'registration_id')::uuid), '{}') into v_kept
      from jsonb_array_elements(p->'members') m where nullif(m->>'registration_id', '') is not null;
    for v_old in
      select id, status from public.volunteer_registrations
      where party_id = v_intake and status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in') and not (id = any (v_kept))
    loop
      update public.volunteer_registrations set status = 'cancelled' where id = v_old.id;
      insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, reason)
      values (v_old.id, v_old.status, 'cancelled', 'self', 'not kept when the Eventbrite RSVP was finished');
    end loop;
  end if;

  -- Capacity, per requested shift, counting everyone still holding a place.
  for v_shift in select distinct jsonb_array_elements_text(m->'shift_ids') from jsonb_array_elements(p->'members') m loop
    select capacity into v_capacity from public.event_shifts where id = v_shift::uuid and event_id = v_event.id;
    if not found then
      raise exception 'unknown_shift:%', v_shift using errcode = 'P0001';
    end if;
    select count(*) into v_taken
      from public.registration_shifts rs
      join public.volunteer_registrations vr on vr.id = rs.registration_id
      where rs.shift_id = v_shift::uuid and vr.status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in')
        and vr.party_id is distinct from v_intake;
    select count(*) into v_requested from jsonb_array_elements(p->'members') m where m->'shift_ids' ? v_shift;
    if v_taken + v_requested > v_capacity then
      raise exception 'shift_full:%', v_shift using errcode = 'P0001';
    end if;
  end loop;

  -- People: an intake member keeps their person; otherwise reuse an exact
  -- adult match (same name and email), else create.
  for v_member in select * from jsonb_array_elements(p->'members') loop
    v_person := null;
    if v_intake is not null and nullif(v_member->>'registration_id', '') is not null then
      select person_id into v_person from public.volunteer_registrations
        where id = (v_member->>'registration_id')::uuid and party_id = v_intake;
      if v_person is null then
        raise exception 'intake_unavailable' using errcode = 'P0001';
      end if;
      update public.people set last_activity_at = now(), phone = coalesce(nullif(v_member->>'phone', ''), phone),
        email = coalesce(email, nullif(v_member->>'email', '')::extensions.citext),
        birth_year = coalesce(nullif(v_member->>'birth_year', '')::integer, birth_year)
      where id = v_person;
    else
      if nullif(v_member->>'email', '') is not null then
        select id into v_person from public.people
          where lower(first_name) = lower(v_member->>'first_name') and lower(last_name) = lower(v_member->>'last_name')
            and email operator(extensions.=) (v_member->>'email')::extensions.citext
          order by created_at limit 1;
      end if;
      if v_person is null then
        insert into public.people (first_name, last_name, email, phone, birth_year, preferred_locale, last_activity_at)
        values (v_member->>'first_name', v_member->>'last_name', nullif(v_member->>'email', ''), nullif(v_member->>'phone', ''),
                nullif(v_member->>'birth_year', '')::integer, coalesce(p->>'locale', 'en'), now())
        returning id into v_person;
      else
        update public.people set last_activity_at = now(), phone = coalesce(nullif(v_member->>'phone', ''), phone) where id = v_person;
      end if;
      if exists (select 1 from public.volunteer_registrations where event_id = v_event.id and person_id = v_person
                 and status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in')) then
        raise exception 'already_registered:%', v_member->>'key' using errcode = 'P0001';
      end if;
    end if;
    v_people := v_people || jsonb_build_object(v_member->>'key', v_person);
    if (v_member->>'is_registrant')::boolean then v_registrant := v_person; end if;
  end loop;

  if v_intake is null then
    insert into public.volunteer_parties (event_id, registrant_person_id, source, utm_source, utm_medium, utm_campaign, utm_content, landing_path)
    values (v_event.id, v_registrant, 'hub', p->>'utm_source', p->>'utm_medium', p->>'utm_campaign', p->>'utm_content', p->>'landing_path')
    returning id into v_party;
  else
    update public.volunteer_parties set registrant_person_id = v_registrant, intake_finished_at = now() where id = v_intake;
    v_party := v_intake;
  end if;

  for v_member in select * from jsonb_array_elements(p->'members') loop
    v_person := (v_people->>(v_member->>'key'))::uuid;
    v_guardian := null;
    if (v_member->>'is_minor')::boolean then
      if (v_member->>'signed_for_by_registrant')::boolean and not (v_member->>'is_registrant')::boolean then
        v_guardian := v_registrant;
      else
        -- A guardian outside the party: they finish their details from their own link.
        insert into public.people (first_name, last_name, email, preferred_locale)
        values ('Parent or guardian', v_member->>'last_name', v_member->>'guardian_email', coalesce(p->>'locale', 'en'))
        returning id into v_guardian;
      end if;
    end if;

    select status into v_prev from public.volunteer_registrations where event_id = v_event.id and person_id = v_person;
    -- Re-joining after a cancellation reuses the row (one registration per person per event).
    insert into public.volunteer_registrations (party_id, event_id, person_id, status, is_minor, guardian_person_id, photo_consent)
    values (v_party, v_event.id, v_person, v_member->>'status', (v_member->>'is_minor')::boolean, v_guardian, (v_member->>'photo_consent')::boolean)
    on conflict (event_id, person_id) do update
      set party_id = excluded.party_id, status = excluded.status, is_minor = excluded.is_minor,
          guardian_person_id = excluded.guardian_person_id, photo_consent = excluded.photo_consent, exception_reason = null, updated_at = now()
    returning id into v_registration;
    delete from public.registration_shifts where registration_id = v_registration;
    insert into public.registration_shifts (registration_id, shift_id, event_id)
      select v_registration, s::uuid, v_event.id from jsonb_array_elements_text(v_member->'shift_ids') s;
    insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, reason)
      values (v_registration, case when v_intake is null then null else v_prev end, v_member->>'status', 'self',
              case when v_intake is null then 'signed up in the Hub' else 'finished the Eventbrite RSVP' end);

    v_result := v_result || jsonb_build_object('key', v_member->>'key', 'registration_id', v_registration, 'person_id', v_person, 'guardian_person_id', v_guardian);
  end loop;

  return jsonb_build_object('party_id', v_party, 'registrant_person_id', v_registrant, 'registrations', v_result);
end;
$$;

revoke execute on function public.create_volunteer_party(jsonb) from public, anon, authenticated;
grant execute on function public.create_volunteer_party(jsonb) to service_role;
revoke execute on function public.import_eventbrite_order(jsonb) from public, anon, authenticated;
grant execute on function public.import_eventbrite_order(jsonb) to service_role;
revoke execute on function public.intake_match_person(text, text, text, text) from public, anon, authenticated;
grant execute on function public.intake_match_person(text, text, text, text) to service_role;
