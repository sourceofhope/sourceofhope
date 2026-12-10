-- Reports (slice 7.4): event outcomes, volunteer hours and giving breakdowns.
begin;
select plan(8);

insert into public.events (id, slug, status, ownership, program_key, starts_at, ends_at, venue_name, address, open_to_public, published_at)
values ('90000000-0000-4000-8000-000000000001', 'report-test', 'published', 'tsoh', 'servingHope', '2031-03-01T15:00:00Z', '2031-03-01T20:00:00Z', 'Hall', '1 Main St', false, now());
insert into public.event_texts (event_id, locale, title) values ('90000000-0000-4000-8000-000000000001', 'en', 'Report Day');
insert into public.event_shifts (id, event_id, label, starts_at, ends_at, capacity) values
  ('91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', 'Morning', '2031-03-01T15:00:00Z', '2031-03-01T17:00:00Z', 10),
  ('91000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001', 'Midday', '2031-03-01T17:00:00Z', '2031-03-01T18:30:00Z', 10);
insert into public.people (id, first_name, last_name) values
  ('92000000-0000-4000-8000-000000000001', 'A', 'R'), ('92000000-0000-4000-8000-000000000002', 'B', 'R'),
  ('92000000-0000-4000-8000-000000000003', 'C', 'R'), ('92000000-0000-4000-8000-000000000004', 'D', 'R');
insert into public.volunteer_parties (id, event_id, registrant_person_id)
values ('93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001');
insert into public.volunteer_registrations (id, party_id, event_id, person_id, status) values
  ('94000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', 'checked_in'),
  ('94000000-0000-4000-8000-000000000002', '93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000002', 'checked_in'),
  ('94000000-0000-4000-8000-000000000003', '93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000003', 'no_show'),
  ('94000000-0000-4000-8000-000000000004', '93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000004', 'cancelled');
insert into public.registration_shifts (registration_id, shift_id, event_id) values
  -- A works both shifts (3.5 h), B the morning (2 h); C's no-show hours don't count.
  ('94000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001'),
  ('94000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001'),
  ('94000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001'),
  ('94000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001');

select is(
  (select row(title, signed_up, checked_in, no_show, cancelled, removed_at_cutoff)::text from public.report_events('2031-03-01', '2031-03-02')),
  row('Report Day', 4, 2, 1, 1, 0)::text,
  'an event''s sign-ups by outcome'
);
select is(
  (select volunteer_minutes from public.report_events('2031-03-01', '2031-03-02')),
  330::bigint, 'hours count each checked-in person''s shifts: 3.5 h + 2 h'
);
select is((select count(*)::int from public.report_events('2031-04-01', '2031-05-01')), 0, 'events outside the period are left out');

delete from public.payments;
insert into public.payments (provider, provider_ref, kind, amount_cents, status, refunded_cents, designation, utm_campaign, created_at) values
  ('stripe', 'pi_r1', 'gift', 10000, 'succeeded', 0, 'general', 'spring_2031_03', '2031-03-05'),
  ('stripe', 'pi_r2', 'gift', 5000, 'partially_refunded', 1000, 'general', null, '2031-03-06'),
  ('stripe', 'in_r3', 'subscription_invoice', 2500, 'succeeded', 0, 'servingHope', 'spring_2031_03', '2031-03-07'),
  ('stripe', 'pi_r4', 'gift', 9900, 'failed', 0, 'general', null, '2031-03-08'),
  ('stripe', 'pi_r5', 'store_order', 3000, 'succeeded', 0, null, null, '2031-03-08');
select is(
  (select row(payments, received_cents, refunded_cents)::text from public.report_giving('2031-03-01', '2031-04-01') where dimension = 'designation' and key = 'general'),
  row(2, 15000::bigint, 1000::bigint)::text, 'by designation: paid gifts only, refunds alongside'
);
select is(
  (select received_cents from public.report_giving('2031-03-01', '2031-04-01') where dimension = 'campaign' and key = 'spring_2031_03'),
  12500::bigint, 'by campaign, across one-time and monthly'
);
select is(
  (select received_cents from public.report_giving('2031-03-01', '2031-04-01') where dimension = 'campaign' and key = ''),
  5000::bigint, 'no campaign is its own row'
);

select ok(not has_function_privilege('anon', 'public.report_events(timestamptz, timestamptz)', 'execute'), 'anon can''t run reports');
select ok(not has_function_privilege('authenticated', 'public.report_giving(timestamptz, timestamptz)', 'execute'), 'nor can signed-in users');

select * from finish();
rollback;
