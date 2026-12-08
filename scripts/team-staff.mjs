// Team page: a Staff group with today's staff (design review 2026-12-05).
// Dry-run by default; add --write to apply. Idempotent: a second run
// reports everything "unchanged".
//
//   SANITY_API_WRITE_TOKEN=... node scripts/team-staff.mjs [--dataset production] [--write]
//
// - creates the "Staff" team group if there isn't one;
// - moves Maryam Ahmed into it (from EPP Spring 2026);
// - adds Cody Washington to it (no title or photo yet: add them in Studio).
//
// It leaves "Show on the team page" alone on purpose: once anyone has that
// switch set, the team page shows only people switched on
// (src/lib/content/team.ts), so setting it for two people would hide
// everyone else.
import { parseArgs } from "node:util";
import { createClient } from "@sanity/client";

const { values } = parseArgs({ options: { dataset: { type: "string", default: "production" }, write: { type: "boolean", default: false } } });
if (values.write && !process.env.SANITY_API_WRITE_TOKEN) {
  console.error("--write needs SANITY_API_WRITE_TOKEN (Sanity → API → Tokens, Editor)");
  process.exit(1);
}
const client = createClient({ projectId: "sgzdqn9z", dataset: values.dataset, apiVersion: "2026-04-10", useCdn: false, token: process.env.SANITY_API_WRITE_TOKEN ?? process.env.SANITY_API_READ_TOKEN, perspective: "raw" });

const STAFF = [
  { name: "Maryam Ahmed", slug: "maryam-ahmed" },
  { name: "Cody Washington", slug: "cody-washington" },
];

const tx = client.transaction();
const plan = [];

let group = await client.fetch(`*[_type == "teamGroup" && lower(name) == "staff" && !(_id in path("drafts.**"))][0]{ _id }`);
if (!group) {
  group = { _id: "teamGroup-staff" };
  tx.createIfNotExists({ _id: group._id, _type: "teamGroup", name: "Staff", slug: { _type: "slug", current: "staff" } });
  plan.push("create group Staff");
} else plan.push(`unchanged group Staff (${group._id})`);

for (const person of STAFF) {
  const existing = await client.fetch(`*[_type == "teamMember" && slug.current == $slug && !(_id in path("drafts.**"))][0]{ _id, "group": teamGroup._ref }`, { slug: person.slug });
  if (!existing) {
    tx.createIfNotExists({ _id: `teamMember-${person.slug}`, _type: "teamMember", name: person.name, slug: { _type: "slug", current: person.slug }, teamGroup: { _type: "reference", _ref: group._id } });
    plan.push(`create ${person.name} in Staff`);
  } else if (existing.group !== group._id) {
    tx.patch(existing._id, (p) => p.set({ teamGroup: { _type: "reference", _ref: group._id } }));
    plan.push(`move ${person.name} to Staff`);
  } else plan.push(`unchanged ${person.name}`);
}

console.log(`${values.write ? "Writing" : "Dry run"} on dataset "${values.dataset}":\n  ${plan.join("\n  ")}`);
if (values.write) {
  await tx.commit();
  console.log("Done. The team page updates within its cache time.");
} else console.log("Nothing written. Add --write to apply.");
