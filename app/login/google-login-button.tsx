"use client";

import { useState } from "react";

// supabase-js (~66 KB gz) is only needed once the
// button is used, so it is loaded on demand instead of
// shipping with the login/signup pages.
function loadSupabaseClient() {
  return import("@/lib/supabase/client");
}

export default function GoogleLoginButton({
  next = "/dashboard",
}: {
  next?: string;
}) {
  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState<string | null>(
      null
    );

  async function signInWithGoogle() {
    setLoading(true);
    setError(null);

    let supabase;

    try {
      const { createClient } =
        await loadSupabaseClient();

      supabase =
        createClient();
    } catch {
      setLoading(false);

      setError(
        "Could not start Google sign-in. Check your connection and try again."
      );

      return;
    }

    const safeNext =
      next.startsWith("/") &&
      !next.startsWith("//")
        ? next
        : "/dashboard";

    const callbackUrl =
      `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        safeNext
      )}`;

    const {
      error: oauthError,
    } =
      await supabase.auth.signInWithOAuth(
        {
          provider: "google",
          options: {
            redirectTo:
              callbackUrl,
          },
        }
      );

    if (oauthError) {
      setLoading(false);

      setError(
        oauthError.message
      );
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={
          signInWithGoogle
        }
        // Warm the chunk as soon as the user shows intent.
        onPointerEnter={() => {
          void loadSupabaseClient().catch(() => {});
        }}
        onFocus={() => {
          void loadSupabaseClient().catch(() => {});
        }}
        disabled={loading}
        className="flex w-full items-center justify-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleIcon />

        {loading
          ? "Connecting..."
          : "Continue with Google"}
      </button>

      {error && (
        <p className="mt-2 text-center text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.41Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.97-.9 6.62-2.36l-3.24-2.54c-.9.6-2.05.96-3.38.96-2.61 0-4.82-1.76-5.61-4.13H3.05v2.62A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.39 13.93A6 6 0 0 1 6.08 12c0-.67.11-1.32.31-1.93V7.45H3.05A10 10 0 0 0 2 12c0 1.61.38 3.14 1.05 4.55l3.34-2.62Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.94c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.64 9.64 0 0 0 12 2a10 10 0 0 0-8.95 5.45l3.34 2.62C7.18 7.7 9.39 5.94 12 5.94Z"
      />
    </svg>
  );
}