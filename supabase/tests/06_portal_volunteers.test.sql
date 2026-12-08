-- merge_intake_person: the intake review queue's "Same person" (slice 6.6).
begin;
select plan(10);

insert into public.staff_users (id, email, name) values ('00000000-0000-4000-8000-0000000000f1', 'staff@example.org', 'Staff');
insert into public.people (id, first_name, last_name, email, phone)
values ('00000000-0000-4000-8000-0000000000a1', 'Rosa', 'Diaz', 'rosa@example.com', null);

create function pg_temp.order_(order_id text, first_name text, event_id text) returns jsonb
language sql as $$
  select public.import_eventbrite_order(jsonb_build_object(
    'event_id', event_id, 'order_id', order_id, 'ticket_count', 1,
    'buyer', jsonb_build_object('first_name', first_name, 'last_name', 'Diaz', 'email', 'rosa@example.com', 'attendee_id', order_id || '-1')))
$$;

-- "Rosie Diaz" with Rosa's email: a new person and an open review.
select pg_temp.order_('2001', 'Rosie', '00000000-0000-4000-8000-000000000003');
update public.people set phone = '214-555-0100' where first_name = 'Rosie';
create temp table r as select id, person_id from public.intake_review where external_ref = '2001';

select throws_ok(
  format($$ select public.merge_intake_person(%L, %L, %L) $$, (select id from r), (select person_id from r), '00000000-0000-4000-8000-0000000000f1'),
  'P0001', 'not_a_candidate', 'a person can''t be merged into themselves'
);

select is(
  public.merge_intake_person((select id from r), '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f1')->>'registrations_moved',
  '1', 'the duplicate''s registration moves over'
);
select is(
  (select registrant_person_id from public.volunteer_parties where eventbrite_order_id = '2001'),
  '00000000-0000-4000-8000-0000000000a1'::uuid, 'the party now belongs to the person on file'
);
select is((select count(*)::int from public.people where id = (select person_id from r)), 0, 'the duplicate person is gone');
select is((select phone from public.people where id = '00000000-0000-4000-8000-0000000000a1'), '214-555-0100', 'a phone only the duplicate had is kept');
select is(
  (select status || ':' || (resolved_by is not null) || ':' || (resolved_at is not null) from public.intake_review where id = (select id from r)),
  'merged:true:true', 'the review is resolved with who and when'
);
select throws_ok(
  format($$ select public.merge_intake_person(%L, %L, %L) $$, (select id from r), '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f1'),
  'P0001', 'review_closed', 'a resolved review can''t be merged again'
);

-- Both signed up for the same event: refused, nothing changes.
select pg_temp.order_('2002', 'Ro', '00000000-0000-4000-8000-000000000003');
create temp table r2 as select id, person_id from public.intake_review where external_ref = '2002';
select is((select count(*)::int from r2), 1, 'a second uncertain match opens a second review');
select throws_ok(
  format($$ select public.merge_intake_person(%L, %L, %L) $$, (select id from r2), '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f1'),
  'P0001', 'already_registered', 'two registrations for one event block the merge'
);
select is((select status from public.intake_review where id = (select id from r2)), 'open', 'the blocked review stays open');

select * from finish();
rollback;
