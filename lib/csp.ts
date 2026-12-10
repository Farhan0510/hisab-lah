// Content Security Policy, built per request with a fresh nonce.
//
// Next.js reads the nonce from the request's Content-Security-Policy
// header and adds it to its own scripts, so every page must render
// dynamically (see app/layout.tsx).
//
// Exceptions, and why:
//   - script-src 'unsafe-eval': heic2any (HEIC -> JPEG for receipts,
//     proofs, QR codes and avatars) runs libheif in a blob: worker that
//     uses `new Function`. Workers created from blob: URLs inherit this
//     policy, so it cannot be relaxed for the worker alone.
//   - style-src 'unsafe-inline': React `style={{...}}` attributes cannot
//     carry a nonce.

export function createNonce() {
  return Buffer.from(
    crypto.randomUUID()
  ).toString("base64");
}

export function buildCsp(
  nonce: string
) {
  const supabaseUrl =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL ?? "";

  const supabaseOrigin =
    supabaseUrl
      ? new URL(supabaseUrl).origin
      : "";

  const supabaseWs =
    supabaseOrigin.replace(
      /^http/,
      "ws"
    );

  const isDev =
    process.env.NODE_ENV ===
    "development";

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabaseOrigin}`,
    "font-src 'self'",
    `connect-src 'self' ${supabaseOrigin} ${supabaseWs}${
      isDev ? " ws:" : ""
    }`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
  ];

  if (!isDev) {
    directives.push(
      "upgrade-insecure-requests"
    );
  }

  return directives
    .join("; ")
    .replace(/\s{2,}/g, " ");
}
