-- Event day (slice 6.7): check-in, undo and closeout.
begin;
select plan(14);

insert into public.staff_users (id, email, name) values
  ('00000000-0000-4000-8000-0000000000f1', 'staff@example.org', 'Staff'),
  ('00000000-0000-4000-8000-0000000000f2', 'other@example.org', 'Other');
-- An event that started an hour ago.
insert into public.events (id, slug, status, ownership, program_key, starts_at, ends_at, venue_name, address, open_to_public, published_at)
values ('70000000-0000-4000-8000-000000000001', 'event-day-test', 'published', 'tsoh', 'servingHope', now() - interval '1 hour', now() + interval '2 hours', 'Hall', '1 Main St', false, now());
insert into public.people (id, first_name, last_name) values
  ('71000000-0000-4000-8000-000000000001', 'Ana', 'Day'),
  ('71000000-0000-4000-8000-000000000002', 'Ben', 'Day'),
  ('71000000-0000-4000-8000-000000000003', 'Cal', 'Day');
insert into public.volunteer_parties (id, event_id, registrant_person_id)
values ('72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001');
insert into public.volunteer_registrations (id, party_id, event_id, person_id, status) values
  ('73000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 'confirmed'),
  ('73000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002', 'confirmed'),
  ('73000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000003', 'cancelled');

-- Check-in
select lives_ok(
  $$ select public.check_in_registration('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1') $$,
  'a confirmed person checks in'
);
select is(
  (select status from public.volunteer_registrations where id = '73000000-0000-4000-8000-000000000001'),
  'checked_in', 'their status is checked_in'
);
select is(
  (select checked_in_by from public.check_ins where registration_id = '73000000-0000-4000-8000-000000000001'),
  '00000000-0000-4000-8000-0000000000f1'::uuid, 'the check-in records who did it'
);
select throws_ok(
  $$ select public.check_in_registration('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'already_checked_in', 'checking in twice is refused'
);
select throws_ok(
  $$ select public.check_in_registration('73000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'not_confirmed', 'a cancelled person can''t check in'
);

-- Undo
select throws_ok(
  $$ select public.undo_check_in('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f2') $$,
  'P0001', 'undo_expired', 'only the person who checked them in can undo'
);
select lives_ok(
  $$ select public.undo_check_in('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1') $$,
  'the same person can undo right away'
);
select is(
  (select status || ':' || (select count(*) from public.check_ins where registration_id = '73000000-0000-4000-8000-000000000001')
    from public.volunteer_registrations where id = '73000000-0000-4000-8000-000000000001'),
  'confirmed:0', 'undo puts them back to confirmed and removes the check-in'
);
select public.check_in_registration('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1');
update public.check_ins set checked_in_at = now() - interval '3 minutes' where registration_id = '73000000-0000-4000-8000-000000000001';
select throws_ok(
  $$ select public.undo_check_in('73000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'undo_expired', 'undo is short-lived'
);

-- Closeout
select throws_ok(
  $$ select public.close_out_event('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'not_started', 'an event that hasn''t started can''t be closed out'
);
select is(
  public.close_out_event('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1'),
  '{"no_shows": 1, "checked_in": 1, "cancelled": 1, "removed_at_cutoff": 0}'::jsonb, 'closeout returns the totals'
);
select is(
  (select status from public.volunteer_registrations where id = '73000000-0000-4000-8000-000000000002'),
  'no_show', 'whoever was still confirmed is a no-show'
);
select throws_ok(
  $$ select public.close_out_event('70000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'already_closed', 'an event closes out once'
);
select throws_ok(
  $$ select public.check_in_registration('73000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000f1') $$,
  'P0001', 'closed_out', 'no check-ins after closeout'
);

select * from finish();
rollback;
