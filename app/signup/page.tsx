import Link from "next/link";
import { signup } from "./actions";
import GoogleLoginButton from "../login/google-login-button";
import SubmitButton from "@/components/submit-button";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    next?: string;
  }>;
}) {
  const params = await searchParams;

  const safeNext =
    params.next &&
    params.next.startsWith("/") &&
    !params.next.startsWith("//")
      ? params.next
      : "/dashboard";

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">
        {/* BACK */}

        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        {/* BRAND */}

        <div className="mt-10">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
            H
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Hisab Lah
          </p>
        </div>

        {/* HEADER */}

        <header className="mt-7">
          <h1 className="text-[30px] font-semibold tracking-[-0.04em]">
            Create your account
          </h1>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Set up your account and start managing shared expenses with your house.
          </p>
        </header>

        {/* ERROR */}

        {params.error && (
          <div className="mt-6 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-sm text-[var(--danger)]">
              {params.error}
            </p>
          </div>
        )}

        {/* GOOGLE */}

<div className="mt-8">
  <GoogleLoginButton
    next={safeNext}
  />
</div>

{/* DIVIDER */}

<div className="my-6 flex items-center gap-3">
  <div className="h-px flex-1 bg-[var(--border)]" />

  <span className="text-[10px] font-medium uppercase tracking-[0.10em] text-[var(--text-muted)]">
    or create with email
  </span>

  <div className="h-px flex-1 bg-[var(--border)]" />
</div>

        {/* FORM */}

        <form
  action={signup}
  className="space-y-5"
>
          <input
            type="hidden"
            name="next"
            value={safeNext}
          />

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Your name
            </label>

            <input
              name="name"
              type="text"
              autoComplete="name"
              required
              placeholder="Farhan"
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>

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

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Password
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

            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Use at least 6 characters.
            </p>
          </div>

          <SubmitButton
            className="w-full rounded-[14px] bg-[var(--accent)] px-4 py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
            pendingText="Creating account..."
          >
            Create account
          </SubmitButton>
        </form>

        {/* LOGIN */}

        <p className="mt-7 text-center text-sm text-[var(--text-muted)]">
          Already registered?{" "}
          <Link
            href={`/login?next=${encodeURIComponent(
              safeNext
            )}`}
            className="font-medium text-[var(--accent)]"
          >
            Log in
          </Link>
        </p>
      </div>
    </main>
  );
}