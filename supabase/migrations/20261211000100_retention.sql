-- Slice 8.1: the retention job (02 §8.3), run daily. "Delete" means
-- removing personal fields and keeping anonymous counts: rows stay for
-- reports, with names, contact details and free text cleared.
--
--   Link tokens                 deleted 30 days after expiry
--   Webhook ledger              1 year
--   Inquiries                   2 years after closing (notes deleted)
--   Payments, store orders      7 years (financial records)
--   Subscriptions               7 years after canceling
--   Agreement status records    7 years; for minors, until 7 years after they turn 18
--   People                      3 years after last activity, once nothing
--                               kept longer (payments, subscriptions,
--                               inquiries, agreements) still points at them
--   Audit log                   7 years
-- Roster exports (30 days) are purged by the exports-purge job.

alter table public.people add column anonymized_at timestamptz;

-- The audit log stays append-only; retention alone may delete entries
-- older than seven years.
create or replace function public.audit_log_is_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.at < now() - interval '7 years' then
      return old;
    end if;
  end if;
  raise exception 'audit_log is append-only';
end;
$$;
revoke execute on function public.audit_log_is_append_only() from public, anon, authenticated;

create function public.apply_retention(p_now timestamptz default now())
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

  -- Housekeeping, not personal data: spent rate-limit windows and old settled differences.
  delete from public.rate_limits where expires_at < p_now;
  delete from public.payment_drift where resolved_at < p_now - interval '1 year';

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
