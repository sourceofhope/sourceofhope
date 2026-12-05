-- Sharing Hope is its own program again (design review 2026-12-01), as on
-- the original site: Serving Hope runs the meal events, Sharing Hope passes
-- food on to partner nonprofits.
alter table public.events drop constraint events_program_key_check;
alter table public.events add constraint events_program_key_check
  check (program_key in ('servingHope', 'sharingHope', 'educationHope', 'wellnessHope', 'outdoorHope', 'internationalHope'));
