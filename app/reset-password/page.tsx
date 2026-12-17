import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { updatePassword } from "./actions";
import SubmitButton from "@/components/submit-button";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
  }>;
}) {
  const params = await searchParams;

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">
        <Link
          href="/login"
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        <div className="mt-10">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
            H
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Hisab Lah
          </p>
        </div>

        <header className="mt-7">
          <h1 className="text-[30px] font-semibold tracking-[-0.04em]">
            Choose a new password
          </h1>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Enter a new password for your account.
          </p>
        </header>

        {params.error && (
          <div className="mt-6 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-sm text-[var(--danger)]">
              {params.error}
            </p>
          </div>
        )}

        {!user ? (
          <div className="mt-8 rounded-[18px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] p-5">
            <p className="text-sm font-semibold text-[var(--warning)]">
              Reset session not found
            </p>

            <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
              Open this page using the password reset link from your email.
              If the link has expired, request another one.
            </p>

            <Link
              href="/forgot-password"
              className="mt-4 block rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0c0e]"
            >
              Request new reset link
            </Link>
          </div>
        ) : (
          <form
            action={updatePassword}
            className="mt-8 space-y-5"
          >
            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                New password
              </label>

              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="Minimum 6 characters"
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Confirm password
              </label>

              <input
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="Enter it again"
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              />
            </div>

            <SubmitButton
              className="w-full rounded-[14px] bg-[var(--accent)] px-4 py-3.5 text-sm font-semibold text-[#0b0c0e] transition active:scale-[0.99]"
              pendingText="Updating..."
            >
              Update password
            </SubmitButton>
          </form>
        )}
      </div>
    </main>
  );
}