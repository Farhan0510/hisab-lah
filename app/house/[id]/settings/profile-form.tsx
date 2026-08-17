"use client";

import { useActionState } from "react";
import { updateDisplayName } from "./actions";

const initialState = {
  error: null as string | null,
  success: null as string | null,
};

export default function ProfileForm({
  currentName,
}: {
  currentName: string;
}) {
  const [state, formAction, pending] =
    useActionState(
      updateDisplayName,
      initialState
    );

  return (
    <form
      action={formAction}
      className="space-y-3"
    >
      <div>
        <input
          name="displayName"
          defaultValue={currentName}
          required
          minLength={2}
          maxLength={50}
          aria-label="Display name"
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
        className="w-full rounded-[14px] bg-[var(--accent)] py-3 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
      >
        {pending
          ? "Saving..."
          : "Save name"}
      </button>
    </form>
  );
}