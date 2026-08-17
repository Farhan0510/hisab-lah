"use client";

import { useActionState } from "react";
import { updatePassword } from "./actions";

const initialState = {
  error: null as string | null,
  success: null as string | null,
};

export default function PasswordForm() {
  const [state, formAction, pending] =
    useActionState(
      updatePassword,
      initialState
    );

  return (
    <form
      action={formAction}
      className="space-y-3"
    >
      <div>
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          New password
        </label>

        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </div>

      <div>
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          Confirm new password
        </label>

        <input
          name="confirmPassword"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Enter it again"
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </div>

      {state.error && (
        <div className="rounded-[12px] bg-[var(--danger-soft)] px-3 py-2.5">
          <p className="text-xs text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {state.success && (
        <div className="rounded-[12px] bg-[var(--accent-soft)] px-3 py-2.5">
          <p className="text-xs text-[var(--accent)]">
            {state.success}
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending
          ? "Changing..."
          : "Change password"}
      </button>
    </form>
  );
}