# Accessibility audit (slice 8.2)

December 2026. Target: WCAG 2.2 level AA across the public site, the Action Hub and the Staff Portal.

## What was checked, and how

| Check | Scope | How | Result |
|---|---|---|---|
| Automated WCAG 2.2 A/AA rules | Every page in the sitemap, the 404 page, all five Hub doors and an event's details, on desktop and phone | axe-core in `e2e/a11y-sweep.spec.ts` | No violations |
| Automated rules in flows | Hub steps (give, volunteer, get help, manage links), every Staff Portal page | axe-core in the feature e2e specs | No violations |
| Reflow (1.4.10) | Every sitemap page at 320px wide | e2e sweep: no sideways scrolling | Passes |
| Text spacing (1.4.12) | Every sitemap page at 320px with WCAG's spacing applied | e2e sweep | Passes after one fix (below) |
| Skip link (2.4.1) | Site-wide | e2e: first Tab stop, moves focus into the main content | Passes |
| Dialog focus (2.4.3, 2.1.2) | The Hub | e2e: 25 Tabs stay inside, Escape closes, focus returns to the button that opened it | Passes |
| Focus visible (2.4.7) | The first 40 Tab stops on Home, Events, Programs, Contact and Store | e2e: every stop has an outline or ring | Passes |
| Pause, stop, hide (2.2.2) | Sponsor strip, home video | e2e: pause controls reachable by keyboard; reduced motion stops them | Passes |
| Target size (2.5.8) | Staff check-in at 360px | e2e: every check-in button at least 44×44 | Passes |
| Label in name (2.5.3) | Download links | Visible text is part of each accessible name | Passes |

## Fixed in this audit

- **Text spacing on Home.** The impact figures (for example "353,000+") were wider than their column at 320px once WCAG's letter spacing was applied, so the page scrolled sideways. The figures can now wrap when they don't fit; at normal spacing nothing changes.
- **Sponsor strip pause button.** It was hidden behind a size rule that undid the visually-hidden style. It now appears whenever a keyboard reaches it.

## Still to do by hand: screen reader passes

Automated tools can't judge what a screen reader announces. Before launch, someone should walk these journeys with **VoiceOver** (iPhone Safari and Mac Safari) and **NVDA** (Windows, with Chrome or Firefox), listening for anything unclear, silent or announced twice:

1. **Header and menu:** open the phone menu, move through About, Programs, Events and Store, then close it.
2. **Event details:** open an event from the Events page and listen to the date, place and shifts.
3. **Get Help:** choose a need, open a service and an event.
4. **Volunteer with a group:** choose a shift, add a person under 18, answer an event's sign-up questions, review, sign up.
5. **Give:** a one-time gift and a monthly gift, through to Stripe's card form.
6. **Staff check-in:** on a phone, search for a volunteer, check them in, undo; then scan a group's QR code and check the group in.
7. **Staff roster:** an event's Attendees tab, then print the roster.

For each, note the screen reader, browser and device, and anything that was confusing. Fix those as AA failures where they break a success criterion.

## Known limits

- Stripe's and PayPal's payment fields run inside their own frames. We check our page around them; the fields themselves are theirs.
- The camera QR scanner depends on the device camera. Every party can also be found and checked in from the event's check-in list, so no one depends on the camera.
