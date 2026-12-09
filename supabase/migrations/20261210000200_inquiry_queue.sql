-- Slice 7.2: the inquiries queue. Staff notes on each inquiry, and when it
-- was closed (retention counts two years from closing, 02 §8.3).

alter table public.inquiries add column closed_at timestamptz;
create index inquiries_status_idx on public.inquiries (status, created_at desc);

-- closed_at follows the status: set when an inquiry closes, cleared if it reopens.
create function public.inquiries_closed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'closed' and old.status is distinct from 'closed' then
    new.closed_at := now();
  elsif new.status <> 'closed' then
    new.closed_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.inquiries_closed_at() from public, anon, authenticated;
create trigger inquiries_closed_at before update of status on public.inquiries
  for each row execute function public.inquiries_closed_at();

create table public.inquiry_notes (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries (id) on delete cascade,
  staff_id uuid references public.staff_users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index inquiry_notes_inquiry_idx on public.inquiry_notes (inquiry_id, created_at);

alter table public.inquiry_notes enable row level security;
alter table public.inquiry_notes force row level security;
revoke all on public.inquiry_notes from anon, authenticated;
