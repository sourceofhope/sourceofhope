-- Slice 6.4: which agreement reminders went out (02 §5.4), so the hourly job
-- never sends one twice. A reminder is claimed by inserting its row first;
-- the unique key makes a second claim on the same day fail.
create table public.reminders_sent (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.volunteer_registrations (id) on delete cascade,
  kind text not null check (kind in ('weekly', 'final')),
  sent_on date not null default ((now() at time zone 'America/Chicago')::date),
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (registration_id, kind, sent_on)
);
create index reminders_sent_registration_idx on public.reminders_sent (registration_id, sent_at desc);

alter table public.reminders_sent enable row level security;
alter table public.reminders_sent force row level security;
revoke all on public.reminders_sent from anon, authenticated;
create trigger reminders_sent_updated_at before update on public.reminders_sent for each row execute function public.set_updated_at();
