import "server-only";
import QRCode from "qrcode";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { linkSecret } from "@/lib/links/session";
import { checkIn, EventDayError } from "./event-day";
import { checkInCode, checkInUrl, readCheckInCode } from "./checkin-code";
import { getRoster, type RosterRow } from "./roster";
import { shiftLabels } from "./roster-files";

/*
 * Party check-in (design review 2026-12-12): one QR per party, in the
 * sign-up email and on the manage page. Staff scan it and check in
 * everyone who's ready in one tap; anyone still missing an agreement is
 * shown, never checked in.
 */

const secret = () => linkSecret(env());
const siteUrl = () => env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org";

/** The URL a party's QR holds. */
export const partyCheckInUrl = (partyId: string) => checkInUrl(siteUrl(), checkInCode(partyId, secret()));

/** The party's QR as SVG markup, for the manage page. */
export const partyCheckInSvg = (partyId: string) => QRCode.toString(partyCheckInUrl(partyId), { type: "svg", margin: 1, errorCorrectionLevel: "M" });

/** The party's QR as SVG markup (pages) and a PNG (email, inline). */
export async function partyCheckInQr(partyId: string): Promise<{ url: string; svg: string; png: Buffer }> {
  const url = partyCheckInUrl(partyId);
  const [svg, png] = await Promise.all([
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }),
    QRCode.toBuffer(url, { type: "png", margin: 2, width: 360, errorCorrectionLevel: "M" }),
  ]);
  return { url, svg, png };
}

export type PartyPerson = { registrationId: string; name: string; isMinor: boolean; status: RosterRow["status"]; agreement: RosterRow["agreement"]; shifts: string };
export type ScannedParty = {
  partyId: string;
  event: { id: string; title: string; startsAt: string; closed: boolean };
  people: PartyPerson[];
};

/** Who a code is for, as staff see it at the door. Null when the code isn't ours or the party is gone. */
export async function scanParty(code: string): Promise<ScannedParty | null> {
  const partyId = readCheckInCode(code, secret());
  if (!partyId) return null;
  const { data: party, error } = await db().from("volunteer_parties").select("id, event_id, events (closed_out_at)").eq("id", partyId).maybeSingle();
  if (error) throw new Error(`scan party: ${error.message}`);
  if (!party) return null;
  const roster = await getRoster(party.event_id, { status: null, withContact: false });
  if (!roster) return null;
  const people = roster.rows
    .filter((row) => row.partyId === partyId)
    .map((row) => ({ registrationId: row.id, name: row.name, isMinor: row.isMinor, status: row.status, agreement: row.agreement, shifts: shiftLabels(row, roster, "") }));
  const closedAt = (party.events as unknown as { closed_out_at: string | null } | null)?.closed_out_at ?? null;
  return { partyId, event: { id: roster.event.id, title: roster.event.title, startsAt: roster.event.startsAt, closed: closedAt !== null }, people };
}

export type PartyCheckInResult = { checkedIn: string[]; already: string[]; notReady: string[] };

/** Check in everyone in the party who's confirmed. The database rules decide; anyone it refuses is reported, not retried. */
export async function checkInParty(staffId: string, code: string): Promise<PartyCheckInResult | null> {
  const party = await scanParty(code);
  if (!party) return null;
  const result: PartyCheckInResult = { checkedIn: [], already: [], notReady: [] };
  for (const person of party.people) {
    if (person.status === "checked_in") result.already.push(person.name);
    else if (person.status !== "confirmed") result.notReady.push(person.name);
    else {
      try {
        await checkIn(staffId, person.registrationId);
        result.checkedIn.push(person.name);
      } catch (error) {
        if (error instanceof EventDayError && error.code === "already_checked_in") result.already.push(person.name);
        else if (error instanceof EventDayError && (error.code === "not_confirmed" || error.code === "closed_out")) result.notReady.push(person.name);
        else throw error;
      }
    }
  }
  return result;
}
