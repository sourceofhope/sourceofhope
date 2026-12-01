-- create_volunteer_party: capacity, cutoff, duplicates and what it writes.
begin;
select plan(9);

-- A one-spot shift on the two-sided meal service (seed event 3).
insert into public.event_shifts (id, event_id, label, starts_at, ends_at, capacity)
select '00000000-0000-4000-8000-000000000039', id, 'One spot', starts_at, ends_at, 1
from public.events where id = '00000000-0000-4000-8000-000000000003';

create function pg_temp.party(first_name text, email text, shift uuid, event uuid default '00000000-0000-4000-8000-000000000003') returns jsonb
language sql as $$
  select jsonb_build_object(
    'event_id', event, 'locale', 'en', 'utm_source', 'print', 'landing_path', '/events',
    'members', jsonb_build_array(jsonb_build_object(
      'key', 'me', 'first_name', first_name, 'last_name', 'Tester', 'email', email, 'phone', '',
      'birth_year', '', 'is_registrant', true, 'is_minor', false, 'signed_for_by_registrant', false,
      'guardian_email', '', 'photo_consent', true, 'status', 'awaiting_agreement',
      'shift_ids', jsonb_build_array(shift)))
  )
$$;

select lives_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Ana', 'ana@example.com', '00000000-0000-4000-8000-000000000039')) $$,
  'the first person takes the one spot'
);
select is(
  (select count(*)::int from public.registration_shifts where shift_id = '00000000-0000-4000-8000-000000000039'), 1,
  'their shift is recorded'
);
select is(
  (select to_status from public.registration_status_history h join public.volunteer_registrations r on r.id = h.registration_id
    join public.people p on p.id = r.person_id where p.email = 'ana@example.com'),
  'awaiting_agreement', 'the starting status is in the history'
);
select is(
  (select utm_source from public.volunteer_parties vp join public.people p on p.id = vp.registrant_person_id where p.email = 'ana@example.com'),
  'print', 'attribution is stored on the party'
);
select throws_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Ben', 'ben@example.com', '00000000-0000-4000-8000-000000000039')) $$,
  'P0001', 'shift_full:00000000-0000-4000-8000-000000000039', 'a full shift is refused'
);
select throws_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Ana', 'ana@example.com', '00000000-0000-4000-8000-000000000031')) $$,
  'P0001', 'already_registered:me', 'the same person can''t sign up twice for one event'
);

-- After a cancellation, the place is free and the person can sign up again.
update public.volunteer_registrations set status = 'cancelled'
  where person_id = (select id from public.people where email = 'ana@example.com');
select lives_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Ana', 'ana@example.com', '00000000-0000-4000-8000-000000000039')) $$,
  'a cancelled person can sign up again'
);

-- Past the cutoff: the event starts within its cutoff window.
update public.events set starts_at = now() + interval '2 hours', ends_at = now() + interval '5 hours'
  where id = '00000000-0000-4000-8000-000000000002';
select throws_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Cy', 'cy@example.com', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000002')) $$,
  'P0001', 'past_cutoff', 'sign-ups close at the cutoff'
);
select throws_ok(
  $$ select public.create_volunteer_party(pg_temp.party('Di', 'di@example.com', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000005')) $$,
  'P0001', 'event_unavailable', 'drafts take no sign-ups'
);

select * from finish();
rollback;
