-- The agreement library (design review 2026-12-12): agreements and events refer to its keys.
begin;
select plan(5);

select is((select array_agg(key order by key) from public.agreement_templates), array['general', 'serving_hope_addendum'], 'the two existing agreements are the first entries');

insert into public.agreement_templates (key, name, valid_months) values ('food_distribution', 'Food distribution partner agreement', 6);
select lives_ok(
  $$update public.events set required_agreements = '{food_distribution}' where id = '00000000-0000-4000-8000-000000000002'$$,
  'an event can require any library entry'
);
select throws_ok(
  $$update public.events set required_agreements = '{not_in_the_library}' where id = '00000000-0000-4000-8000-000000000002'$$,
  '23503', 'unknown_agreement', 'but not one the library doesn''t have'
);
insert into public.people (id, first_name, last_name) values ('c1000000-0000-4000-8000-000000000001', 'Lib', 'Test');
select throws_ok(
  $$insert into public.agreements (subject_person_id, signer_person_id, type, template_id, template_version) values ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'nope', 't', '1')$$,
  '23503', null, 'agreements only use library keys'
);
select throws_ok(
  $$insert into public.agreement_templates (key, name) values ('Bad Key!', 'x')$$,
  '23514', null, 'keys are simple slugs'
);

select * from finish();
rollback;
