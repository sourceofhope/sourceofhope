-- Slices 4.4–4.6: what gifts, monthly gifts and inquiries need beyond 2.4.
-- Attribution follows 02 §3 (UTMs plus the landing path on every record a
-- person creates). Forward-only.

alter table public.payments
  add column landing_path text,
  -- A monthly gift's or sponsorship's invoice belongs to its subscription.
  add column subscription_id uuid;

alter table public.subscriptions
  -- The Stripe customer, for Customer Portal sessions from a manage link.
  add column provider_customer_ref text,
  add column designation text,
  add column tribute_type text check (tribute_type in ('honor', 'memory')),
  add column tribute_name text,
  add column utm_source text,
  add column utm_medium text,
  add column utm_campaign text,
  add column utm_content text,
  add column landing_path text,
  add column canceled_at timestamptz,
  add constraint subscriptions_tribute check ((tribute_type is null) = (tribute_name is null));

alter table public.payments
  add constraint payments_subscription_fk foreign key (subscription_id) references public.subscriptions (id) on delete set null;
create index payments_subscription_idx on public.payments (subscription_id);

alter table public.inquiries
  add column business_name text,
  add column tier_key text,
  add column logo_listing_consent boolean,
  add column landing_path text;

-- Receipts are sent once per payment, whatever retries happen (02 §6.1).
alter table public.payments add column receipt_sent_at timestamptz;
