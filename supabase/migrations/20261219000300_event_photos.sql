-- Design review 2026-12-12: photos from each event, uploaded by staff, shown
-- as that event's album on its program's page. The images live in Sanity
-- (like event hero images); this keeps which belong to which event, their
-- alt text, their order, and whether everyone pictured agreed to photos.
-- Only cleared photos are shown publicly.

create table public.event_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  asset_id text not null check (asset_id ~ '^image-[a-f0-9]+-\d+x\d+-[a-z0-9]+$'),
  alt text not null default '' check (char_length(alt) <= 200),
  position integer not null default 0,
  consent_cleared boolean not null default false,
  created_by uuid references public.staff_users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, asset_id)
);
create index event_photos_event_idx on public.event_photos (event_id, position);

alter table public.event_photos enable row level security;
alter table public.event_photos force row level security;
revoke all on public.event_photos from anon, authenticated;
create trigger event_photos_updated_at before update on public.event_photos for each row execute function public.set_updated_at();
