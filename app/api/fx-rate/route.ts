import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getFxRate } from "@/lib/fx";
import { isSupportedCurrency } from "@/lib/currency";

export const runtime = "nodejs";

const NO_STORE = {
  "Cache-Control": "no-store",
};

export async function GET(
  request: Request
) {
  const supabase =
    await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Not signed in." },
      { status: 401, headers: NO_STORE }
    );
  }

  const params = new URL(
    request.url
  ).searchParams;

  const from = params.get("from");
  const to = params.get("to");

  if (
    !isSupportedCurrency(from) ||
    !isSupportedCurrency(to)
  ) {
    return NextResponse.json(
      { error: "Unsupported currency." },
      { status: 400, headers: NO_STORE }
    );
  }

  // Same currency needs no lookup and costs no rate-limit hit.
  if (from === to) {
    return NextResponse.json(
      { rate: 1, from, to, asOf: null },
      { headers: NO_STORE }
    );
  }

  const rateLimit =
    await consumeRateLimit(
      supabase,
      "fx_rate"
    );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          rateLimit.message ||
          "Too many rate lookups.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE,
          "Retry-After": String(
            rateLimit.retryAfterSeconds
          ),
        },
      }
    );
  }

  const result = await getFxRate(
    from,
    to
  );

  if (!result.ok) {
    // The client falls back to a manual rate.
    return NextResponse.json(
      { error: result.error },
      { status: 502, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    {
      rate: result.rate,
      from,
      to,
      asOf: result.asOf,
    },
    { headers: NO_STORE }
  );
}
