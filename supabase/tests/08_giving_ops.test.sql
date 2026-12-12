-- Giving operations (slices 7.1–7.3): refund limits; inquiry closing;
-- and the schema review: no card, bank or account data anywhere.
begin;
select plan(4);

select throws_ok(
  $$ insert into public.payments (provider, provider_ref, kind, amount_cents, status, refunded_cents) values ('stripe', 'pi_bad', 'gift', 100, 'refunded', 200) $$,
  '23514', null, 'a refund can''t exceed the payment'
);

insert into public.inquiries (id, type) values ('80000000-0000-4000-8000-000000000001', 'planned_giving');
update public.inquiries set status = 'closed' where id = '80000000-0000-4000-8000-000000000001';
select isnt((select closed_at from public.inquiries where id = '80000000-0000-4000-8000-000000000001'), null, 'closing an inquiry records when');
update public.inquiries set status = 'follow_up' where id = '80000000-0000-4000-8000-000000000001';
select is((select closed_at from public.inquiries where id = '80000000-0000-4000-8000-000000000001'), null, 'reopening clears it');

-- 02 §4: no card, bank or PayPal account data is ever stored.
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.columns
     where table_schema = 'public'
       and column_name ~* '(^|_)(card|cards|cvc|cvv|pan|iban|bic|swift|routing|bank|exp_month|exp_year|expiry|account_number|paypal_account|payer_id)(_|$)' $$,
  'no column holds card, bank or payment-account data'
);

select * from finish();
rollback;
