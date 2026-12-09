-- Slice 7.1: what the portal's Giving view needs beyond 4.4–4.6.
-- refunded_cents: how much of a payment has gone back (Stripe's
-- amount_refunded, PayPal's refunds added up), so totals can be net.
-- failed_at: when an attempt last failed; a payment that later succeeded
-- with failed_at set is one that recovered (a retried card, a smart retry).

alter table public.payments
  add column refunded_cents integer not null default 0 check (refunded_cents >= 0),
  add column failed_at timestamptz,
  add constraint payments_refund_le_amount check (refunded_cents <= amount_cents);

create index payments_created_idx on public.payments (created_at desc);
create index subscriptions_status_idx on public.subscriptions (status, created_at desc);

-- Totals for the Giving view, counted in Postgres so they aren't capped by
-- the API's row limit. "Received" counts what was paid, including payments
-- later refunded; refunded_cents says how much went back.
create function public.giving_summary(p_kinds text[], p_from timestamptz default null, p_to timestamptz default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'received_cents', coalesce(sum(p.amount_cents) filter (where p.status in ('succeeded', 'refunded', 'partially_refunded')), 0),
    'refunded_cents', coalesce(sum(p.refunded_cents) filter (where p.status in ('succeeded', 'refunded', 'partially_refunded')), 0),
    'received_count', count(*) filter (where p.status in ('succeeded', 'refunded', 'partially_refunded')),
    'recovered_count', count(*) filter (where p.status in ('succeeded', 'refunded', 'partially_refunded') and p.failed_at is not null),
    'failed_count', count(*) filter (where p.status = 'failed'),
    'pending_count', count(*) filter (where p.status = 'pending')
  )
  from public.payments p
  where (p_from is null or p.created_at >= p_from)
    and (p_to is null or p.created_at < p_to)
    and p.kind = any (p_kinds);
$$;

-- Monthly gifts and sponsorships by kind and status: how many, and dollars a month.
create function public.subscription_summary()
returns table (kind text, status text, subscriptions integer, monthly_cents bigint)
language sql
stable
set search_path = ''
as $$
  select s.kind, s.status, count(*)::integer, coalesce(sum(s.amount_cents), 0)::bigint
  from public.subscriptions s
  group by s.kind, s.status;
$$;

revoke all on function public.giving_summary(text[], timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.subscription_summary() from public, anon, authenticated;
grant execute on function public.giving_summary(text[], timestamptz, timestamptz) to service_role;
grant execute on function public.subscription_summary() to service_role;
