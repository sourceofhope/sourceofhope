import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * A party's check-in code (design review 2026-12-12): the party's id and a
 * signature, so it can't be guessed or forged, and nothing about the people
 * in it. It only does anything for signed-in staff with volunteers.manage:
 * the QR opens /staff/scan, where they check the party in. It sits in the
 * URL's fragment, so it never reaches a server log.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sign = (partyId: string, secret: string) => createHmac("sha256", secret).update(`checkin:${partyId}`).digest().subarray(0, 16).toString("base64url");

export function checkInCode(partyId: string, secret: string): string {
  return `${partyId}.${sign(partyId, secret)}`;
}

/** The party a code is for, or null when the code is malformed or wasn't signed with this secret. */
export function readCheckInCode(code: string, secret: string): string | null {
  const [partyId, signature, extra] = code.trim().split(".");
  if (extra !== undefined || !partyId || !signature || !UUID.test(partyId)) return null;
  const expected = Buffer.from(sign(partyId, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? partyId : null;
}

/** What the QR holds: the Staff Portal's scan page with the code in the fragment. */
export const checkInUrl = (siteUrl: string, code: string) => `${siteUrl.replace(/\/$/, "")}/staff/scan#c=${code}`;
