-- Retention (slice 8.1, 02 §8.3): old personal fields are cleared, rows
-- stay for counts, and anything still within its period is left alone.
begin;
select plan(18);

-- People: an old volunteer, a recent one, an old donor whose gift is
-- still within seven years, and a minor whose agreement is kept until 25.
insert into public.people (id, first_name, last_name, email, phone, last_activity_at, created_at) values
  ('b1000000-0000-4000-8000-000000000001', 'Olive', 'Old', 'olive@example.org', '555-0101', now() - interval '4 years', now() - interval '5 years'),
  ('b1000000-0000-4000-8000-000000000002', 'Rita', 'Recent', 'rita@example.org', null, now() - interval '1 year', now() - interval '5 years'),
  ('b1000000-0000-4000-8000-000000000003', 'Dana', 'Donor', 'dana@example.org', null, now() - interval '4 years', now() - interval '5 years'),
  ('b1000000-0000-4000-8000-000000000005', 'Gus', 'Guardian', 'gus@example.org', null, now() - interval '9 years', now() - interval '9 years');
insert into public.people (id, first_name, last_name, birth_year, last_activity_at, created_at) values
  ('b1000000-0000-4000-8000-000000000004', 'Mia', 'Minor', extract(year from now())::int - 17, now() - interval '9 years', now() - interval '9 years');

insert into public.events (id, slug, status, ownership, program_key, starts_at, ends_at, venue_name, address, open_to_public)
values ('b2000000-0000-4000-8000-000000000001', 'retention-test', 'archived', 'tsoh', 'servingHope', now() - interval '4 years', now() - interval '4 years' + interval '3 hours', 'Hall', '1 Main St', false);
insert into public.volunteer_parties (id, event_id, registrant_person_id)
values ('b3000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001');
insert into public.volunteer_registrations (id, party_id, event_id, person_id, status, exception_reason)
values ('b4000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'checked_in', 'Came with her neighbor Pat');
insert into public.registration_status_history (registration_id, from_status, to_status, actor_kind, reason)
values ('b4000000-0000-4000-8000-000000000001', 'confirmed', 'checked_in', 'system', 'Called Olive at home');

insert into public.payments (provider, provider_ref, kind, amount_cents, status, person_id, tribute_type, tribute_name, created_at) values
  ('stripe', 'pi_ret_old', 'gift', 5000, 'succeeded', null, 'memory', 'Grandpa Joe', now() - interval '8 years'),
  ('stripe', 'pi_ret_new', 'gift', 5000, 'succeeded', 'b1000000-0000-4000-8000-000000000003', null, null, now() - interval '6 years');

insert into public.agreements (subject_person_id, signer_person_id, type, template_id, template_version, status, sent_at, completed_at, valid_until) values
  ('b1000000-0000-4000-8000-000000000004', 'b1000000-0000-4000-8000-000000000005', 'general', 't', '1', 'completed', now() - interval '9 years', now() - interval '9 years', now() - interval '8 years'),
  ('b1000000-0000-4000-8000-000000000005', 'b1000000-0000-4000-8000-000000000005', 'general', 't', '1', 'completed', now() - interval '9 years', now() - interval '9 years', now() - interval '8 years');

insert into public.inquiries (id, type, person_id, message, preferred_contact, status, closed_at) values
  ('b5000000-0000-4000-8000-000000000001', 'planned_giving', 'b1000000-0000-4000-8000-000000000002', 'About my will', 'email', 'closed', now() - interval '3 years'),
  ('b5000000-0000-4000-8000-000000000002', 'planned_giving', 'b1000000-0000-4000-8000-000000000002', 'Call me', 'phone', 'closed', now() - interval '1 year');
insert into public.inquiry_notes (inquiry_id, body) values ('b5000000-0000-4000-8000-000000000001', 'Left a voicemail');

insert into public.link_tokens (purpose, subject_type, subject_id, token_hash, expires_at) values
  ('manage', 'party', 'b3000000-0000-4000-8000-000000000001', repeat('a', 64), now() - interval '31 days'),
  ('manage', 'party', 'b3000000-0000-4000-8000-000000000001', repeat('b', 64), now() - interval '29 days');
insert into public.integration_events (provider, external_event_id, type, received_at) values
  ('stripe', 'evt_ret_old', 'x', now() - interval '13 months'),
  ('stripe', 'evt_ret_new', 'x', now() - interval '11 months');
insert into public.audit_log (action, target_type, actor_kind, at) values
  ('test.old', 'test', 'system', now() - interval '8 years'),
  ('test.new', 'test', 'system', now() - interval '6 years');

select lives_ok($$select public.apply_retention()$$, 'retention runs');

select is((select first_name || '|' || last_name || '|' || coalesce(email::text, '-') || '|' || coalesce(phone, '-') from public.people where id = 'b1000000-0000-4000-8000-000000000001'), 'Removed||-|-', 'an inactive volunteer''s name and contact details are removed');
select isnt((select anonymized_at from public.people where id = 'b1000000-0000-4000-8000-000000000001'), null, 'and the person is marked');
select is((select count(*)::int from public.volunteer_registrations where id = 'b4000000-0000-4000-8000-000000000001' and status = 'checked_in' and exception_reason is null), 1, 'the registration stays for counts, without its note');
select is((select reason from public.registration_status_history where registration_id = 'b4000000-0000-4000-8000-000000000001'), null, 'status history keeps no free text');
select is((select email::text from public.people where id = 'b1000000-0000-4000-8000-000000000002'), 'rita@example.org', 'a recently active person is kept');
select is((select email::text from public.people where id = 'b1000000-0000-4000-8000-000000000003'), 'dana@example.org', 'a donor with a gift inside seven years is kept');

select is((select tribute_name from public.payments where provider_ref = 'pi_ret_old'), null, 'a payment over seven years old loses its tribute name');
select is((select amount_cents from public.payments where provider_ref = 'pi_ret_old'), 5000, 'and keeps its amount');

select is((select count(*)::int from public.agreements where subject_person_id = 'b1000000-0000-4000-8000-000000000005'), 0, 'an adult''s agreement record goes after seven years');
select is((select count(*)::int from public.agreements where subject_person_id = 'b1000000-0000-4000-8000-000000000004'), 1, 'a minor''s is kept until seven years after they turn 18');
select is((select email::text from public.people where id = 'b1000000-0000-4000-8000-000000000005'), 'gus@example.org', 'a guardian who signed a kept agreement is kept');

select is((select message from public.inquiries where id = 'b5000000-0000-4000-8000-000000000001'), null, 'an inquiry closed over two years ago loses its message');
select is((select count(*)::int from public.inquiry_notes where inquiry_id = 'b5000000-0000-4000-8000-000000000001'), 0, 'and its notes');
select is((select message from public.inquiries where id = 'b5000000-0000-4000-8000-000000000002'), 'Call me', 'a recently closed inquiry is kept');

select is((select array_agg(token_hash order by token_hash) from public.link_tokens where subject_id = 'b3000000-0000-4000-8000-000000000001'), array[repeat('b', 64)], 'link tokens go 30 days after expiry');
select is((select array_agg(external_event_id) from public.integration_events where external_event_id like 'evt_ret_%'), array['evt_ret_new'], 'webhook events go after a year');
select is((select array_agg(action) from public.audit_log where action like 'test.%'), array['test.new'], 'audit entries go after seven years, and no sooner');

select * from finish();
rollback;
