-- Design review 2026-12-12: events pick their agreements from a library of
-- the organization's DocuSign templates, instead of two fixed types.
-- Each entry names a DocuSign template (and optionally a version for
-- minors), how long a signature stays valid, and whether every volunteer
-- signs it. The two agreements that existed become the first entries;
-- their template ids fall back to DOCUSIGN_TEMPLATES until staff set them.

create table public.agreement_templates (
  id uuid primary key default gen_random_uuid(),
  -- Stable; agreements and events refer to it.
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  docusign_template_id text check (docusign_template_id ~ '^[0-9A-Za-z-]{8,64}$'),
  minor_template_id text check (minor_template_id ~ '^[0-9A-Za-z-]{8,64}$'),
  valid_months integer not null default 12 check (valid_months between 1 and 60),
  -- Every volunteer signs it for every event (the general agreement).
  always_required boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agreement_templates enable row level security;
alter table public.agreement_templates force row level security;
revoke all on public.agreement_templates from anon, authenticated;
create trigger agreement_templates_updated_at before update on public.agreement_templates for each row execute function public.set_updated_at();

insert into public.agreement_templates (key, name, valid_months, always_required) values
  ('general', 'Volunteer agreement', 12, true),
  ('serving_hope_addendum', 'Serving Hope addendum', 12, false);

-- Agreements point at the library.
alter table public.agreements drop constraint agreements_type_check;
alter table public.agreements add constraint agreements_type_fkey foreign key (type) references public.agreement_templates (key) on update cascade;

-- Events may list any library entry; an array can't hold a foreign key, so a trigger checks.
alter table public.events drop constraint events_required_agreements_check;
create function public.events_required_agreements_known() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.required_agreements) as k
    where not exists (select 1 from public.agreement_templates t where t.key = k)
  ) then
    raise exception 'unknown_agreement' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.events_required_agreements_known() from public, anon, authenticated;
create trigger events_required_agreements_known before insert or update of required_agreements on public.events
  for each row execute function public.events_required_agreements_known();
