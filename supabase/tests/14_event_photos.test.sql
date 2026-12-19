-- Event photos (design review 2026-12-12).
begin;
select plan(3);

select lives_ok(
  $$insert into public.event_photos (event_id, asset_id, alt) values ('00000000-0000-4000-8000-000000000002', 'image-abc123-1200x800-jpg', 'Volunteers packing boxes')$$,
  'a Sanity image asset id is accepted'
);
select throws_ok(
  $$insert into public.event_photos (event_id, asset_id) values ('00000000-0000-4000-8000-000000000002', 'https://example.com/x.jpg')$$,
  '23514', null, 'only Sanity asset ids, never arbitrary URLs'
);
select is((select consent_cleared from public.event_photos where asset_id = 'image-abc123-1200x800-jpg'), false, 'photos start hidden until consent is confirmed');

select * from finish();
rollback;
