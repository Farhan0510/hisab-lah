import Link from "next/link";
import { requestPasswordReset } from "./actions";
import SubmitButton from "@/components/submit-button";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    sent?: string;
  }>;
}) {
  const params = await searchParams;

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
            Reset your password
          </h1>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Enter your email and we&apos;ll send you a password reset link.
          </p>
        </header>

        {params.error && (
          <div className="mt-6 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-sm text-[var(--danger)]">
              {params.error}
            </p>
          </div>
        )}

        {params.sent === "1" && (
          <div className="mt-6 rounded-[14px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-4 py-3">
            <p className="text-sm font-medium text-[var(--accent)]">
              Check your email
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              If an account exists for that email, open the reset link we sent you.
            </p>
          </div>
        )}

        <form
          action={requestPasswordReset}
          className="mt-8 space-y-5"
        >
          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Email
            </label>

            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>

          <SubmitButton
            className="w-full rounded-[14px] bg-[var(--accent)] px-4 py-3.5 text-sm font-semibold text-[#0b0c0e] transition active:scale-[0.99]"
            pendingText="Sending..."
          >
            Send reset link
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}