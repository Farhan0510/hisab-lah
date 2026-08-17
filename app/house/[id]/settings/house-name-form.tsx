"use client";

import { useActionState } from "react";
import {
  updateHouseName,
  type HouseNameActionState,
} from "./house-actions";

const initialState: HouseNameActionState = {
  error: null,
  success: null,
};

export default function HouseNameForm({
  houseId,
  currentName,
}: {
  houseId: string;
  currentName: string;
}) {
  const boundAction =
    updateHouseName.bind(
      null,
      houseId
    );

  const [state, formAction, pending] =
    useActionState(
      boundAction,
      initialState
    );

  return (
    <form
      action={formAction}
      className="space-y-3"
    >
      <input
        name="houseName"
        defaultValue={currentName}
        required
        minLength={2}
        maxLength={60}
        aria-label="House name"
        className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
      />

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
          : "Save house name"}
      </button>
    </form>
  );
}