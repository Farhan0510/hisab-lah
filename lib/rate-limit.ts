import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

/*
 * App-side rate limiting backed by the consume_rate_limit RPC
 * (supabase/migrations/20261211_rate_limits.sql). Limits live in
 * the rate_limit_rules table, not here.
 */

export type RateLimitBucket =
  | "ocr"
  | "invite"
  | "export"
  | "upload"
  | "house_create"
  | "member_add"
  | "comment"
  | "password_change"
  | "fx_rate";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
  message: string | null;
  // The limiter itself failed (failClosed only).
  unavailable?: boolean;
};

const BUCKET_MESSAGES: Record<
  RateLimitBucket,
  string
> = {
  ocr: "Too many receipt scans.",
  invite: "Too many invite attempts.",
  export: "Too many exports.",
  upload: "Too many uploads.",
  house_create: "Too many houses created.",
  member_add: "Too many roommates added.",
  comment: "Too many comments.",
  password_change: "Too many password changes.",
  fx_rate: "Too many exchange rate lookups.",
};

// Postgres raises this from the invite RPCs (PostgREST maps it to 429).
export const RATE_LIMITED_PG_CODE =
  "PT429";

export function formatRetryAfter(
  seconds: number
) {
  if (seconds < 60) {
    return "in a minute";
  }

  const minutes =
    Math.ceil(seconds / 60);

  if (minutes < 60) {
    return `in ${minutes} min`;
  }

  const hours =
    Math.ceil(minutes / 60);

  return `in ${hours} hour${
    hours === 1 ? "" : "s"
  }`;
}

export function rateLimitMessage(
  bucket: RateLimitBucket,
  retryAfterSeconds: number
) {
  return `${BUCKET_MESSAGES[bucket]} Try again ${formatRetryAfter(
    retryAfterSeconds
  )}.`;
}

/*
 * Client IP as seen by Vercel. x-real-ip and x-vercel-forwarded-for
 * are set by Vercel's edge; x-forwarded-for is the fallback.
 */
export async function getClientIp() {
  const headerList =
    await headers();

  const direct =
    headerList.get("x-real-ip") ||
    headerList
      .get("x-vercel-forwarded-for")
      ?.split(",")[0];

  const forwarded =
    headerList
      .get("x-forwarded-for")
      ?.split(",")[0];

  const ip =
    (direct || forwarded || "").trim();

  return ip || null;
}

/*
 * Consumes one hit of `bucket` for the signed-in user (and `ip`
 * for per-IP rules). If the limiter itself fails, `failClosed`
 * decides: block (paid OCR) or allow and log (everything else).
 */
export async function consumeRateLimit(
  supabase: SupabaseClient,
  bucket: RateLimitBucket,
  {
    ip = null,
    failClosed = false,
  }: {
    ip?: string | null;
    failClosed?: boolean;
  } = {}
): Promise<RateLimitResult> {
  const { data, error } =
    await supabase.rpc(
      "consume_rate_limit",
      {
        p_bucket: bucket,
        p_ip: ip,
      }
    );

  const row =
    Array.isArray(data)
      ? data[0]
      : data;

  if (error || !row) {
    console.error(
      `Rate limit check failed (${bucket}):`,
      error?.message ?? "no result"
    );

    return failClosed
      ? {
          allowed: false,
          retryAfterSeconds: 60,
          unavailable: true,
          message:
            "This feature is temporarily unavailable. Please try again shortly.",
        }
      : {
          allowed: true,
          retryAfterSeconds: 0,
          message: null,
        };
  }

  const retryAfterSeconds =
    Number(
      row.retry_after_seconds
    ) || 0;

  if (row.allowed) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      message: null,
    };
  }

  return {
    allowed: false,
    retryAfterSeconds,
    message:
      rateLimitMessage(
        bucket,
        retryAfterSeconds
      ),
  };
}

/*
 * Blocked export downloads: a browser navigation (plain <a href>)
 * goes back to the export page with a banner; anything else gets
 * a 429 JSON body.
 */
export function exportRateLimitedResponse(
  request: Request,
  houseId: string,
  result: RateLimitResult
) {
  const message =
    result.message ||
    "Too many exports. Please try again later.";

  if (
    request.headers.get(
      "sec-fetch-mode"
    ) === "navigate"
  ) {
    const url = new URL(
      `/house/${houseId}/export`,
      request.url
    );

    // Only the number travels in the URL; the page
    // builds the message, so no arbitrary text is shown.
    url.searchParams.set(
      "rate_limited",
      String(
        result.retryAfterSeconds
      )
    );

    return NextResponse.redirect(
      url,
      303
    );
  }

  return NextResponse.json(
    {
      error: message,
    },
    {
      status: 429,

      headers: {
        "Cache-Control":
          "no-store",
        "Retry-After":
          String(
            result.retryAfterSeconds
          ),
      },
    }
  );
}
