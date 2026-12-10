-- reconcile-payments (slice 7.5): one open difference per record and field;
-- once resolved, the same difference can open again.
begin;
select plan(4);

insert into public.payment_drift (source, record_id, provider, provider_ref, field, ours, theirs)
values ('payment', 'a0000000-0000-4000-8000-000000000001', 'stripe', 'pi_drift', 'status', 'pending', 'paid');

select throws_ok(
  $$insert into public.payment_drift (source, record_id, provider, provider_ref, field) values ('payment', 'a0000000-0000-4000-8000-000000000001', 'stripe', 'pi_drift', 'status')$$,
  '23505', null, 'a second open row for the same difference is refused'
);

update public.payment_drift set resolved_at = now() where record_id = 'a0000000-0000-4000-8000-000000000001';
select lives_ok(
  $$insert into public.payment_drift (source, record_id, provider, provider_ref, field) values ('payment', 'a0000000-0000-4000-8000-000000000001', 'stripe', 'pi_drift', 'status')$$,
  'a resolved difference can open again'
);

select throws_ok(
  $$insert into public.payment_drift (source, record_id, provider, provider_ref, field) values ('payment', 'a0000000-0000-4000-8000-000000000002', 'stripe', 'pi_x', 'card_number')$$,
  '23514', null, 'only known fields are recorded'
);

select hasnt_column('public', 'payment_drift', 'email', 'no contact details are kept with a difference');

select * from finish();
rollback;
