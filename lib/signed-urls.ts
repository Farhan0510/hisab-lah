import type { SupabaseClient } from "@supabase/supabase-js";

// =========================================
// AVATARS: batched + reused per viewer
// =========================================
//
// A signed URL changes on every call, so the browser
// re-downloads avatars on every navigation. Avatar URLs
// are signed for AVATAR_EXPIRY and reused while at least
// AVATAR_MIN_REMAINING is left, so the same viewer sees a
// stable URL for about an hour and the image is cached.
//
// The cache key includes the viewer's user id: a URL is
// only ever handed back to the user whose own session
// (and storage RLS) produced it.

const AVATAR_EXPIRY_SECONDS = 2 * 60 * 60;
const AVATAR_MIN_REMAINING_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

const avatarUrlCache = new Map<
  string,
  {
    url: string;
    expiresAt: number;
  }
>();

function pruneAvatarCache(now: number) {
  for (const [key, entry] of avatarUrlCache) {
    if (
      entry.expiresAt - now <
      AVATAR_MIN_REMAINING_MS
    ) {
      avatarUrlCache.delete(key);
    }
  }

  // Still too big: drop the oldest insertions.
  const excess =
    avatarUrlCache.size - MAX_CACHE_ENTRIES;

  if (excess > 0) {
    let removed = 0;

    for (const key of avatarUrlCache.keys()) {
      if (removed >= excess) {
        break;
      }

      avatarUrlCache.delete(key);
      removed++;
    }
  }
}

/**
 * Signs avatar paths in one request (cache misses only).
 * Returns a map of path -> signed URL; paths that could
 * not be signed are absent.
 */
export async function signAvatarUrls(
  supabase: SupabaseClient,
  viewerId: string,
  paths: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const now = Date.now();
  const result = new Map<string, string>();
  const missing: string[] = [];

  for (const path of new Set(paths)) {
    if (!path) {
      continue;
    }

    const cached = avatarUrlCache.get(
      `${viewerId}:${path}`
    );

    if (
      cached &&
      cached.expiresAt - now >=
        AVATAR_MIN_REMAINING_MS
    ) {
      result.set(path, cached.url);
    } else {
      missing.push(path);
    }
  }

  if (missing.length === 0) {
    return result;
  }

  const { data } = await supabase.storage
    .from("avatars")
    .createSignedUrls(
      missing,
      AVATAR_EXPIRY_SECONDS
    );

  const expiresAt =
    now + AVATAR_EXPIRY_SECONDS * 1000;

  for (const entry of data ?? []) {
    if (!entry.path || !entry.signedUrl) {
      continue;
    }

    result.set(entry.path, entry.signedUrl);

    avatarUrlCache.set(
      `${viewerId}:${entry.path}`,
      {
        url: entry.signedUrl,
        expiresAt,
      }
    );
  }

  if (avatarUrlCache.size > MAX_CACHE_ENTRIES) {
    pruneAvatarCache(now);
  }

  return result;
}

// =========================================
// PRIVATE DOCUMENTS: batched, never cached
// =========================================

/**
 * Signs several paths in one bucket with one request.
 * For financial documents (QR codes, receipts, proofs):
 * short expiry and no reuse.
 */
export async function signPrivateUrls(
  supabase: SupabaseClient,
  bucket: string,
  paths: string[],
  expiresInSeconds: number
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = [...new Set(paths)].filter(Boolean);

  if (unique.length === 0) {
    return result;
  }

  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrls(
      unique,
      expiresInSeconds
    );

  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) {
      result.set(entry.path, entry.signedUrl);
    }
  }

  return result;
}
