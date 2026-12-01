-- Slice 6.1: a volunteer party signs up in one transaction (02 §5).
-- The application checks every party rule first (src/lib/volunteer/party.ts)
-- and works out each person's starting status; this function is the last
-- word on the things only the database can decide safely:
--   * capacity: the event row is locked, so concurrent sign-ups for the same
--     event queue up and a shift is never oversold;
--   * the cutoff: no new sign-ups once the event's cutoff has passed;
--   * one registration per person per event.
-- People are matched by exact name and email (adults) or created.

create or replace function public.create_volunteer_party(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.events%rowtype;
  v_member jsonb;
  v_shift text;
  v_person uuid;
  v_guardian uuid;
  v_registrant uuid;
  v_party uuid;
  v_registration uuid;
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

  -- Capacity, per requested shift, counting everyone still holding a place.
  for v_shift in select distinct jsonb_array_elements_text(m->'shift_ids') from jsonb_array_elements(p->'members') m loop
    select capacity into v_capacity from public.event_shifts where id = v_shift::uuid and event_id = v_event.id;
    if not found then
      raise exception 'unknown_shift:%', v_shift using errcode = 'P0001';
    end if;
    select count(*) into v_taken
      from public.registration_shifts rs
      join public.volunteer_registrations vr on vr.id = rs.registration_id
      where rs.shift_id = v_shift::uuid and vr.status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in');
    select count(*) into v_requested from jsonb_array_elements(p->'members') m where m->'shift_ids' ? v_shift;
    if v_taken + v_requested > v_capacity then
      raise exception 'shift_full:%', v_shift using errcode = 'P0001';
    end if;
  end loop;

  -- People: reuse an exact adult match (same name and email), else create.
  for v_member in select * from jsonb_array_elements(p->'members') loop
    v_person := null;
    if nullif(v_member->>'email', '') is not null then
      select id into v_person from public.people
        where lower(first_name) = lower(v_member->>'first_name') and lower(last_name) = lower(v_member->>'last_name')
          and email = (v_member->>'email')::extensions.citext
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
    if exists (select 1 from public.volunteer_registrations where event_id = v_event.id and person_id = v_person and status in ('incomplete', 'awaiting_agreement', 'confirmed', 'checked_in')) then
      raise exception 'already_registered:%', v_member->>'key' using errcode = 'P0001';
    end if;
    v_people := v_people || jsonb_build_object(v_member->>'key', v_person);
    if (v_member->>'is_registrant')::boolean then v_registrant := v_person; end if;
  end loop;

  insert into public.volunteer_parties (event_id, registrant_person_id, source, utm_source, utm_medium, utm_campaign, utm_content, landing_path)
  values (v_event.id, v_registrant, 'hub', p->>'utm_source', p->>'utm_medium', p->>'utm_campaign', p->>'utm_content', p->>'landing_path')
  returning id into v_party;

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
      values (v_registration, null, v_member->>'status', 'self', 'signed up in the Hub');

    v_result := v_result || jsonb_build_object('key', v_member->>'key', 'registration_id', v_registration, 'person_id', v_person, 'guardian_person_id', v_guardian);
  end loop;

  return jsonb_build_object('party_id', v_party, 'registrant_person_id', v_registrant, 'registrations', v_result);
end;
$$;

revoke execute on function public.create_volunteer_party(jsonb) from public, anon, authenticated;
grant execute on function public.create_volunteer_party(jsonb) to service_role;
