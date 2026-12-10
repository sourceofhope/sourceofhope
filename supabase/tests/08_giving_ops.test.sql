-- Giving operations (slices 7.1–7.3): totals in Postgres, refunds and recoveries; inquiry closing;
-- and the schema review: no card, bank or account data anywhere.
begin;
select plan(12);

-- Start from an empty mirror so the totals are only these rows.
delete from public.payments;
insert into public.payments (provider, provider_ref, kind, amount_cents, status, refunded_cents, failed_at, created_at) values
  ('stripe', 'pi_a', 'gift', 10000, 'succeeded', 0, null, '2026-11-10T12:00:00Z'),
  ('stripe', 'pi_b', 'gift', 5000, 'partially_refunded', 1500, null, '2026-11-11T12:00:00Z'),
  ('stripe', 'in_c', 'subscription_invoice', 2500, 'succeeded', 0, '2026-11-12T12:00:00Z', '2026-11-12T11:00:00Z'),
  ('stripe', 'in_d', 'subscription_invoice', 2500, 'failed', 0, '2026-11-13T12:00:00Z', '2026-11-13T11:00:00Z'),
  ('paypal', 'ORDER1', 'gift', 4000, 'refunded', 4000, null, '2026-11-14T12:00:00Z'),
  ('stripe', 'pi_e', 'gift', 7000, 'pending', 0, null, '2026-11-15T12:00:00Z'),
  ('stripe', 'pi_old', 'gift', 99900, 'succeeded', 0, null, '2026-10-01T12:00:00Z'),
  ('stripe', 'pi_store', 'store_order', 3000, 'succeeded', 0, null, '2026-11-10T12:00:00Z');

select is(
  public.giving_summary(array['gift', 'subscription_invoice', 'sponsor_invoice'], '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z'),
  '{"received_cents": 21500, "refunded_cents": 5500, "received_count": 4, "recovered_count": 1, "failed_count": 1, "pending_count": 1}'::jsonb,
  'November: received counts refunded payments too, refunds add up, failures and unfinished are counted apart'
);
select is(
  (public.giving_summary(array['subscription_invoice'], '2026-11-01T00:00:00Z', null) ->> 'received_cents')::int,
  2500, 'one kind at a time, open-ended'
);
select is(
  (public.giving_summary(array['gift']) ->> 'received_cents')::int,
  118900, 'all time, without the store'
);

select throws_ok(
  $$ insert into public.payments (provider, provider_ref, kind, amount_cents, status, refunded_cents) values ('stripe', 'pi_bad', 'gift', 100, 'refunded', 200) $$,
  '23514', null, 'a refund can''t exceed the payment'
);

insert into public.subscriptions (provider, provider_ref, kind, amount_cents, status, business_name, tier_key) values
  ('stripe', 'sub_1', 'monthly_gift', 2500, 'active', null, null),
  ('stripe', 'sub_2', 'monthly_gift', 1000, 'active', null, null),
  ('stripe', 'sub_3', 'monthly_gift', 5000, 'past_due', null, null),
  ('stripe', 'sub_4', 'business_sponsor', 25000, 'active', 'Acme', 'partner');
select is(
  (select monthly_cents from public.subscription_summary() where kind = 'monthly_gift' and status = 'active'),
  3500::bigint, 'active monthly gifts add up per month'
);
select is(
  (select subscriptions from public.subscription_summary() where kind = 'monthly_gift' and status = 'past_due'),
  1, 'past-due ones are counted apart'
);

select ok(not has_function_privilege('anon', 'public.giving_summary(text[], timestamptz, timestamptz)', 'execute'), 'anon can''t total giving');
select ok(not has_function_privilege('authenticated', 'public.giving_summary(text[], timestamptz, timestamptz)', 'execute'), 'signed-in users can''t either');
select ok(not has_function_privilege('anon', 'public.subscription_summary()', 'execute'), 'nor list monthly totals');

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
