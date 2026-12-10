-- Slice 7.4: operational reports, counted in Postgres. QuickBooks remains
-- the accounting record (02 §2); these are for running programs.

-- Per event that started in [p_from, p_to): sign-ups by outcome, and
-- volunteer hours = for each person who checked in, the length of every
-- shift they signed up for.
create function public.report_events(p_from timestamptz default null, p_to timestamptz default null)
returns table (
  event_id uuid,
  title text,
  starts_at timestamptz,
  signed_up integer,
  checked_in integer,
  no_show integer,
  cancelled integer,
  removed_at_cutoff integer,
  volunteer_minutes bigint
)
language sql
stable
set search_path = ''
as $$
  select
    e.id,
    coalesce(t.title, e.slug),
    e.starts_at,
    count(r.id) filter (where r.status not in ('incomplete'))::integer,
    count(r.id) filter (where r.status = 'checked_in')::integer,
    count(r.id) filter (where r.status = 'no_show')::integer,
    count(r.id) filter (where r.status = 'cancelled')::integer,
    count(r.id) filter (where r.status = 'removed_at_cutoff')::integer,
    coalesce((
      select sum(extract(epoch from (s.ends_at - s.starts_at)) / 60)::bigint
      from public.volunteer_registrations cr
      join public.registration_shifts rs on rs.registration_id = cr.id
      join public.event_shifts s on s.id = rs.shift_id
      where cr.event_id = e.id and cr.status = 'checked_in'
    ), 0)::bigint
  from public.events e
  left join public.event_texts t on t.event_id = e.id and t.locale = 'en'
  left join public.volunteer_registrations r on r.event_id = e.id
  where e.ownership = 'tsoh'
    and (p_from is null or e.starts_at >= p_from)
    and (p_to is null or e.starts_at < p_to)
  group by e.id, t.title, e.slug, e.starts_at
  order by e.starts_at;
$$;

-- Gifts and monthly or sponsorship payments in [p_from, p_to), grouped by
-- designation and by campaign (utm_campaign). Received includes payments
-- later refunded; refunded says how much went back.
create function public.report_giving(p_from timestamptz default null, p_to timestamptz default null)
returns table (dimension text, key text, payments integer, received_cents bigint, refunded_cents bigint)
language sql
stable
set search_path = ''
as $$
  with paid as (
    select coalesce(p.designation, 'general') as designation, p.utm_campaign as campaign, p.amount_cents, p.refunded_cents
    from public.payments p
    where p.kind in ('gift', 'subscription_invoice', 'sponsor_invoice')
      and p.status in ('succeeded', 'refunded', 'partially_refunded')
      and (p_from is null or p.created_at >= p_from)
      and (p_to is null or p.created_at < p_to)
  )
  select 'designation', designation, count(*)::integer, sum(amount_cents)::bigint, sum(refunded_cents)::bigint from paid group by designation
  union all
  select 'campaign', coalesce(campaign, ''), count(*)::integer, sum(amount_cents)::bigint, sum(refunded_cents)::bigint from paid group by campaign
  order by 1, 4 desc;
$$;

revoke all on function public.report_events(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.report_giving(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.report_events(timestamptz, timestamptz) to service_role;
grant execute on function public.report_giving(timestamptz, timestamptz) to service_role;
