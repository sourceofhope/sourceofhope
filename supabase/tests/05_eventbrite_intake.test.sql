-- import_eventbrite_order and finishing an intake party (02 §5.6).
begin;
select plan(18);

-- Someone already on file, for the match and the uncertain match.
insert into public.people (id, first_name, last_name, email)
values ('00000000-0000-4000-8000-0000000000a1', 'Rosa', 'Diaz', 'rosa@example.com');

create function pg_temp.order_(order_id text, first_name text, last_name text, email text, tickets int, attendees jsonb default '[]') returns jsonb
language sql as $$
  select public.import_eventbrite_order(jsonb_build_object(
    'event_id', '00000000-0000-4000-8000-000000000003', 'order_id', order_id, 'ticket_count', tickets,
    'buyer', jsonb_build_object('first_name', first_name, 'last_name', last_name, 'email', email, 'attendee_id', order_id || '-1'),
    'attendees', attendees))
$$;

-- An exact name + email match links to the person on file.
select is(pg_temp.order_('1001', 'Rosa', 'Diaz', 'ROSA@example.com', 1)->>'status', 'imported', 'a new order is imported');
select is(
  (select registrant_person_id from public.volunteer_parties where eventbrite_order_id = '1001'),
  '00000000-0000-4000-8000-0000000000a1'::uuid, 'an exact name and email match reuses the person'
);
select is(
  (select status from public.volunteer_registrations r join public.volunteer_parties vp on vp.id = r.party_id where vp.eventbrite_order_id = '1001'),
  'incomplete', 'the buyer starts unfinished'
);
select is(
  (select source || ':' || intake_party_size from public.volunteer_parties where eventbrite_order_id = '1001'),
  'eventbrite_intake:1', 'the party is marked as Eventbrite intake'
);
select is((select count(*)::int from public.intake_review), 0, 'an exact match needs no review');

-- The same order again changes nothing.
select is(pg_temp.order_('1001', 'Rosa', 'Diaz', 'rosa@example.com', 1)->>'status', 'known', 'a known order is skipped');
select is((select count(*)::int from public.volunteer_parties where eventbrite_order_id = '1001'), 1, 'still one party');

-- The same email with a different name: a new person, and a review.
select is(
  pg_temp.order_('1002', 'Rosie', 'Diaz', 'rosa@example.com', 3, jsonb_build_array(
    jsonb_build_object('attendee_id', '1002-2', 'first_name', 'Tom', 'last_name', 'Diaz', 'email', ''),
    jsonb_build_object('attendee_id', '1002-3', 'first_name', '', 'last_name', '', 'email', '')
  ))->>'people', '2', 'named guests join the party; unnamed tickets don''t create people'
);
select isnt(
  (select registrant_person_id from public.volunteer_parties where eventbrite_order_id = '1002'),
  '00000000-0000-4000-8000-0000000000a1'::uuid, 'a different name is never merged silently'
);
select is(
  (select candidate_person_ids from public.intake_review where external_ref = '1002'),
  array['00000000-0000-4000-8000-0000000000a1'::uuid], 'the uncertain match goes to intake review with the candidate'
);
select is((select intake_party_size from public.volunteer_parties where eventbrite_order_id = '1002'), 3, 'the party size includes unnamed tickets');

-- Already signed up in the Hub: the order is noted, nothing else changes.
select public.create_volunteer_party(jsonb_build_object(
  'event_id', '00000000-0000-4000-8000-000000000003', 'locale', 'en',
  'members', jsonb_build_array(jsonb_build_object(
    'key', 'me', 'first_name', 'Hana', 'last_name', 'Lee', 'email', 'hana@example.com', 'phone', '',
    'birth_year', '', 'is_registrant', true, 'is_minor', false, 'signed_for_by_registrant', false,
    'guardian_email', '', 'photo_consent', false, 'status', 'awaiting_agreement',
    'shift_ids', jsonb_build_array('00000000-0000-4000-8000-000000000031')))));
select is(pg_temp.order_('1003', 'Hana', 'Lee', 'hana@example.com', 1)->>'status', 'already_registered', 'someone already signed up is noted, not duplicated');

-- Finishing: the buyer keeps their registration, Tom is dropped, a new adult joins.
create function pg_temp.finish_1002() returns jsonb
language sql as $$
  select public.create_volunteer_party(jsonb_build_object(
    'event_id', '00000000-0000-4000-8000-000000000003', 'locale', 'en',
    'intake_party_id', (select id from public.volunteer_parties where eventbrite_order_id = '1002'),
    'members', jsonb_build_array(
      jsonb_build_object(
        'key', 'me', 'registration_id', (select r.id from public.volunteer_registrations r join public.volunteer_parties vp on vp.id = r.party_id
                                          where vp.eventbrite_order_id = '1002' and r.person_id = vp.registrant_person_id),
        'first_name', 'Rosie', 'last_name', 'Diaz', 'email', 'rosa@example.com', 'phone', '2145550100',
        'birth_year', '', 'is_registrant', true, 'is_minor', false, 'signed_for_by_registrant', false,
        'guardian_email', '', 'photo_consent', true, 'status', 'awaiting_agreement',
        'shift_ids', jsonb_build_array('00000000-0000-4000-8000-000000000031')),
      jsonb_build_object(
        'key', 'm2', 'first_name', 'Ivy', 'last_name', 'Diaz', 'email', 'ivy@example.com', 'phone', '',
        'birth_year', '', 'is_registrant', false, 'is_minor', false, 'signed_for_by_registrant', false,
        'guardian_email', '', 'photo_consent', false, 'status', 'incomplete',
        'shift_ids', jsonb_build_array('00000000-0000-4000-8000-000000000031')))))
$$;
select lives_ok($$ select pg_temp.finish_1002() $$, 'the registrant finishes the RSVP');
select is(
  (select array_agg(p.first_name || ':' || r.status order by p.first_name) from public.volunteer_registrations r
    join public.people p on p.id = r.person_id join public.volunteer_parties vp on vp.id = r.party_id where vp.eventbrite_order_id = '1002'),
  array['Ivy:incomplete', 'Rosie:awaiting_agreement', 'Tom:cancelled'], 'kept, added and dropped people end in the right states'
);
select is(
  (select from_status || '>' || to_status from public.registration_status_history h join public.volunteer_registrations r on r.id = h.registration_id
    join public.people p on p.id = r.person_id where p.first_name = 'Rosie' order by h.created_at desc, h.to_status limit 1),
  'incomplete>awaiting_agreement', 'the finish is recorded as a transition'
);
select isnt((select intake_finished_at from public.volunteer_parties where eventbrite_order_id = '1002'), null, 'the party is marked finished');
select throws_ok($$ select pg_temp.finish_1002() $$, 'P0001', 'intake_unavailable', 'a party can only be finished once');

-- Hub sign-ups match email case-insensitively too.
update public.volunteer_registrations set status = 'cancelled' where person_id = (select id from public.people where email = 'hana@example.com' limit 1);
select public.create_volunteer_party(jsonb_build_object(
  'event_id', '00000000-0000-4000-8000-000000000003', 'locale', 'en',
  'members', jsonb_build_array(jsonb_build_object(
    'key', 'me', 'first_name', 'Hana', 'last_name', 'Lee', 'email', 'HANA@Example.com', 'phone', '',
    'birth_year', '', 'is_registrant', true, 'is_minor', false, 'signed_for_by_registrant', false,
    'guardian_email', '', 'photo_consent', false, 'status', 'awaiting_agreement',
    'shift_ids', jsonb_build_array('00000000-0000-4000-8000-000000000031')))));
select is((select count(*)::int from public.people where lower(email::text) = 'hana@example.com'), 1, 'the same email in other capitals is the same person');

select * from finish();
rollback;
