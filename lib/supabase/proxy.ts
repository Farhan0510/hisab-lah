import {
  createServerClient,
} from "@supabase/ssr";

import {
  NextResponse,
  type NextRequest,
} from "next/server";

export async function updateSession(
  request: NextRequest,
  extraRequestHeaders: Record<
    string,
    string
  > = {}
) {
  // Rebuilt on every NextResponse.next so the forwarded
  // request carries both the refreshed cookies and the
  // extra headers (e.g. the per-request CSP nonce).
  const forwardedHeaders = () => {
    const headers =
      new Headers(
        request.headers
      );

    for (const [
      name,
      value,
    ] of Object.entries(
      extraRequestHeaders
    )) {
      headers.set(
        name,
        value
      );
    }

    return headers;
  };

  let response =
    NextResponse.next({
      request: {
        headers:
          forwardedHeaders(),
      },
    });

  const supabase =
    createServerClient(
      process.env
        .NEXT_PUBLIC_SUPABASE_URL!,
      process.env
        .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },

          setAll(
            cookiesToSet
          ) {
            cookiesToSet.forEach(
              ({
                name,
                value,
              }) =>
                request.cookies.set(
                  name,
                  value
                )
            );

            response =
              NextResponse.next({
                request: {
                  headers:
                    forwardedHeaders(),
                },
              });

            cookiesToSet.forEach(
              ({
                name,
                value,
                options,
              }) =>
                response.cookies.set(
                  name,
                  value,
                  options
                )
            );
          },
        },
      }
    );

  // Refresh the auth session.
  //
  // Do not remove this call.
  await supabase.auth.getClaims();

  return response;
}
