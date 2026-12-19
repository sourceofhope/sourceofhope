-- Sign-up questions (design review 2026-12-12): per event, answered once per group.
begin;
select plan(5);

insert into public.event_questions (id, event_id, label, kind, options, required) values
  ('d1000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Organization name', 'text', '{}', true),
  ('d1000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Pickup window', 'choice', '{Morning,Afternoon}', false);

select throws_ok(
  $$insert into public.event_questions (event_id, label, kind, options) values ('00000000-0000-4000-8000-000000000002', 'Pick one', 'choice', '{Only}')$$,
  '23514', null, 'a choice question needs at least two choices'
);

insert into public.people (id, first_name, last_name, last_activity_at, created_at) values ('d2000000-0000-4000-8000-000000000001', 'Quinn', 'Asker', now() - interval '4 years', now() - interval '4 years');
insert into public.volunteer_parties (id, event_id, registrant_person_id) values ('d3000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001');
insert into public.party_answers (party_id, question_id, value) values ('d3000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'Plano Pantry');

select throws_ok(
  $$insert into public.party_answers (party_id, question_id, value) values ('d3000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'Again')$$,
  '23505', null, 'one answer per group per question'
);

select is((select count(*)::int from public.party_answers where party_id = 'd3000000-0000-4000-8000-000000000001'), 1, 'the answer is stored');
select lives_ok($$select public.apply_retention()$$, 'retention runs');
select is((select count(*)::int from public.party_answers where party_id = 'd3000000-0000-4000-8000-000000000001'), 0, 'answers go with the person who gave them');

select * from finish();
rollback;
