-- Slice 7.3: store orders recorded from checkout and the payment webhooks,
-- and worked in the portal. payment_ref is the provider's payment (Stripe
-- PaymentIntent, PayPal capture), which refunds point at; provider_ref is
-- what checkout created (PaymentIntent, Checkout Session or PayPal order).
-- Still no card, bank or PayPal account data (02 §4).

alter table public.store_orders
  add column payment_ref text,
  add column shipping_method text,
  add column paid_at timestamptz,
  add column fulfilled_at timestamptz,
  add column fulfilled_by uuid references public.staff_users (id) on delete set null,
  add column staff_note text check (char_length(staff_note) <= 1000);

create index store_orders_status_idx on public.store_orders (status, created_at desc);
create index store_orders_payment_ref_idx on public.store_orders (provider, payment_ref);
create index store_order_items_order_idx on public.store_order_items (order_id);
