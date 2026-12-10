// Absolute origin for links that leave the app (auth emails, invites).
// Prefers NEXT_PUBLIC_SITE_URL; otherwise uses the current origin in the
// browser, or the Vercel deployment URL on the server, so preview
// deployments link back to themselves.
export function getSiteUrl() {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL;

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (typeof window !== "undefined") {
    return window.location.origin;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  return "http://localhost:3000";
}
