-- Design review 2026-12-12: a smaller Staff Portal. Giving lives in Stripe,
-- so the payment-differences check and the Giving pages' summaries go; two-step
-- sign-in and the Integrations page go too, and with it integrations.manage.
-- Payments still mirror Stripe and PayPal for receipts and the giving report.

drop table public.payment_drift;
drop function public.giving_summary(text[], timestamptz, timestamptz);
drop function public.subscription_summary();

delete from public.staff_permissions where permission_key = 'integrations.manage';
alter table public.staff_permissions drop constraint staff_permissions_permission_key_check;
alter table public.staff_permissions add constraint staff_permissions_permission_key_check check (permission_key in (
  'events.manage', 'events.publish', 'volunteers.manage', 'volunteers.contact', 'rosters.export',
  'agreements.manage', 'giving.view', 'inquiries.manage', 'store.manage', 'content.edit',
  'reports.view', 'people.manage'
));

-- Retention without the dropped table.
create or replace function public.apply_retention(p_now timestamptz default now())
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_counts jsonb := '{}';
  v_n integer;
begin
  delete from public.link_tokens where expires_at < p_now - interval '30 days';
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('linkTokens', v_n);

  delete from public.integration_events where received_at < p_now - interval '1 year';
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('webhookEvents', v_n);

  -- Housekeeping, not personal data: spent rate-limit windows.
  delete from public.rate_limits where expires_at < p_now;

  -- Inquiries: two years after closing.
  delete from public.inquiry_notes n using public.inquiries i
    where n.inquiry_id = i.id and i.status = 'closed' and coalesce(i.closed_at, i.updated_at) < p_now - interval '2 years';
  update public.inquiries set person_id = null, message = null, preferred_contact = null
    where status = 'closed' and coalesce(closed_at, updated_at) < p_now - interval '2 years'
      and (person_id is not null or message is not null or preferred_contact is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('inquiries', v_n);

  -- Financial records: seven years.
  update public.payments set person_id = null, tribute_type = null, tribute_name = null
    where created_at < p_now - interval '7 years' and (person_id is not null or tribute_name is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('payments', v_n);

  update public.subscriptions set person_id = null, tribute_type = null, tribute_name = null, provider_customer_ref = null
    where status = 'canceled' and coalesce(canceled_at, updated_at) < p_now - interval '7 years'
      and (person_id is not null or tribute_name is not null or provider_customer_ref is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('subscriptions', v_n);

  update public.store_orders set contact_name = null, contact_email = null, contact_phone = null,
      shipping_line1 = null, shipping_line2 = null, shipping_city = null, shipping_postal_code = null, staff_note = null
    where created_at < p_now - interval '7 years' and (contact_name is not null or contact_email is not null or shipping_line1 is not null);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('storeOrders', v_n);

  -- Agreements: seven years; a minor's are kept until seven years after they turn 18.
  delete from public.agreements a
    where coalesce(a.completed_at, a.sent_at, a.created_at) < p_now - interval '7 years'
      and not exists (
        select 1 from public.people s
        where s.id = a.subject_person_id and s.birth_year is not null and s.birth_year + 25 >= extract(year from p_now)
      );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('agreements', v_n);

  -- People: three years after their last activity, once nothing kept longer
  -- points at them. Their registrations stay, for counts, without free text.
  with gone as (
    update public.people p
      set first_name = 'Removed', last_name = '', email = null, phone = null, birth_year = null, anonymized_at = p_now
      where p.anonymized_at is null
        and coalesce(p.last_activity_at, p.created_at) < p_now - interval '3 years'
        and not exists (select 1 from public.payments x where x.person_id = p.id)
        and not exists (select 1 from public.subscriptions x where x.person_id = p.id)
        and not exists (select 1 from public.inquiries x where x.person_id = p.id)
        and not exists (select 1 from public.agreements x where x.subject_person_id = p.id or x.signer_person_id = p.id)
      returning p.id
  ), registrations as (
    update public.volunteer_registrations r
      set exception_reason = null, eventbrite_attendee_id = null
      where r.person_id in (select id from gone)
      returning r.id
  ), history as (
    update public.registration_status_history h set reason = null
      where h.registration_id in (select id from registrations) and h.reason is not null
      returning h.id
  )
  select count(*) into v_n from gone;
  v_counts := v_counts || jsonb_build_object('people', v_n);

  delete from public.audit_log where at < p_now - interval '7 years';
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('auditEntries', v_n);

  return v_counts;
end;
$$;
revoke execute on function public.apply_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.apply_retention(timestamptz) to service_role;
