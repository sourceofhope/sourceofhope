import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { newNonce, REPORTING_ENDPOINTS, staffCsp } from "@/lib/security/csp";

/**
 * Keep the staff session fresh (02 §7): runs in the proxy for /staff routes,
 * so Server Components always see a valid session and refreshed cookies are
 * written back. Without Supabase configured (CI, local without the stack),
 * it passes the request through and pages send people to sign-in.
 *
 * Each response also gets the Staff Portal's CSP with a fresh nonce
 * (slice 8.1). Next reads the nonce from the request's CSP header and puts
 * it on its own scripts; every /staff page renders per request.
 */
export async function refreshStaffSession(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const csp = staffCsp({ nonce: newNonce(), dev: process.env.NODE_ENV === "development" });
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set("content-security-policy", csp);
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("content-security-policy", csp);
    res.headers.set("reporting-endpoints", REPORTING_ENDPOINTS);
    // The Staff Portal is never indexed, whatever happens below.
    res.headers.set("x-robots-tag", "noindex, nofollow");
    return res;
  };
  let response = next();
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  // Validates and refreshes the token. Don't add logic between client creation and this call.
  await supabase.auth.getUser();
  return response;
}
