-- Slice 6.6: portal Volunteers & Agreements (02 §5, §7; spec §15).
--   * eventbrite_orders.handled_at/handled_by: an order cancelled on
--     Eventbrite stays on the intake page until a staff member has decided
--     what to do here (cancelling on our side is never automatic).
--   * merge_intake_person: the intake review queue's "Same person". The
--     person created at import is folded into the existing one in one
--     transaction: registrations, parties, guardianships, agreements, gifts
--     and other open reviews move over, then the duplicate row goes. If both
--     are signed up for the same event it refuses: staff cancel one first.
-- Forward-only. Rollback note: drop the function and the two columns.

alter table public.eventbrite_orders
  add column handled_at timestamptz,
  add column handled_by uuid references public.staff_users (id) on delete set null;

create or replace function public.merge_intake_person(p_review uuid, p_into uuid, p_staff uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_review public.intake_review%rowtype;
  v_dup uuid;
  v_moved integer;
begin
  select * into v_review from public.intake_review where id = p_review for update;
  if not found or v_review.status <> 'open' then
    raise exception 'review_closed' using errcode = 'P0001';
  end if;
  v_dup := v_review.person_id;
  if v_dup is null or v_dup = p_into or not (p_into = any (v_review.candidate_person_ids)) then
    raise exception 'not_a_candidate' using errcode = 'P0001';
  end if;
  -- One registration per person per event: a clash needs a person's decision.
  if exists (
    select 1 from public.volunteer_registrations a
    join public.volunteer_registrations b on b.event_id = a.event_id
    where a.person_id = v_dup and b.person_id = p_into
  ) then
    raise exception 'already_registered' using errcode = 'P0001';
  end if;

  update public.volunteer_registrations set person_id = p_into, updated_at = now() where person_id = v_dup;
  get diagnostics v_moved = row_count;
  update public.volunteer_registrations set guardian_person_id = p_into, updated_at = now() where guardian_person_id = v_dup;
  update public.volunteer_parties set registrant_person_id = p_into, updated_at = now() where registrant_person_id = v_dup;
  update public.agreements set subject_person_id = p_into, updated_at = now() where subject_person_id = v_dup;
  update public.agreements set signer_person_id = p_into, updated_at = now() where signer_person_id = v_dup;
  update public.payments set person_id = p_into where person_id = v_dup;
  update public.subscriptions set person_id = p_into where person_id = v_dup;
  update public.inquiries set person_id = p_into where person_id = v_dup;

  -- Keep what only the duplicate knew (a phone number, a newer locale).
  update public.people p set
    phone = coalesce(p.phone, d.phone),
    email = coalesce(p.email, d.email),
    last_activity_at = greatest(p.last_activity_at, d.last_activity_at),
    updated_at = now()
  from public.people d
  where p.id = p_into and d.id = v_dup;

  -- Other open reviews about the duplicate now talk about the merged person.
  update public.intake_review set person_id = p_into, updated_at = now() where person_id = v_dup and id <> p_review;
  update public.intake_review
    set candidate_person_ids = array_remove(array_remove(candidate_person_ids, v_dup), person_id), updated_at = now()
    where v_dup = any (candidate_person_ids);

  update public.intake_review
    set status = 'merged', resolved_by = p_staff, resolved_at = now(), person_id = p_into, updated_at = now()
    where id = p_review;
  delete from public.people where id = v_dup;

  return jsonb_build_object('merged_person_id', v_dup, 'into_person_id', p_into, 'registrations_moved', v_moved);
end;
$$;

revoke execute on function public.merge_intake_person(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_intake_person(uuid, uuid, uuid) to service_role;
