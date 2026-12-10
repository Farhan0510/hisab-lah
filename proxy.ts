import {
  type NextRequest,
} from "next/server";

import {
  buildCsp,
  createNonce,
} from "@/lib/csp";

import {
  updateSession,
} from "@/lib/supabase/proxy";

export async function proxy(
  request: NextRequest
) {
  const nonce =
    createNonce();

  const csp =
    buildCsp(
      nonce
    );

  // Next.js reads the nonce from the request's CSP header
  // and applies it to its scripts during rendering.
  const response =
    await updateSession(
      request,
      {
        "x-nonce":
          nonce,

        "Content-Security-Policy":
          csp,
      }
    );

  response.headers.set(
    "Content-Security-Policy",
    csp
  );

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
