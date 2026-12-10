-- Slice 7.5: reconcile-payments. The daily job compares our mirror of
-- payments, subscriptions and store orders with Stripe and PayPal, and
-- records each difference here until a later run finds it settled. The
-- portal Overview shows the open ones (giving.view; store.manage for
-- store orders).

create table public.payment_drift (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('payment', 'subscription', 'store_order')),
  record_id uuid not null,
  provider text not null check (provider in ('stripe', 'paypal')),
  provider_ref text not null,
  field text not null check (field in ('status', 'amount', 'refunded', 'missing')),
  ours text,
  theirs text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- One open difference per record and field.
create unique index payment_drift_open_idx on public.payment_drift (source, record_id, field) where resolved_at is null;
create index payment_drift_record_idx on public.payment_drift (record_id);

alter table public.payment_drift enable row level security;
alter table public.payment_drift force row level security;
revoke all on public.payment_drift from anon, authenticated;
