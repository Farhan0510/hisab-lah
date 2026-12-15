"use client";

import { useActionState } from "react";
import {
  updateSimplifyDebts,
  type HouseNameActionState,
} from "./house-actions";

const initialState: HouseNameActionState = {
  error: null,
  success: null,
};

export default function SimplifyDebtsForm({
  houseId,
  simplifyDebts,
  hasConfirmedPayments,
}: {
  houseId: string;
  simplifyDebts: boolean;
  hasConfirmedPayments: boolean;
}) {
  const boundAction =
    updateSimplifyDebts.bind(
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
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="simplifyDebts"
          defaultChecked={simplifyDebts}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Simplify debts across the house
      </label>

      {hasConfirmedPayments && (
        <div className="rounded-[12px] bg-[var(--surface-raised)] px-3 py-2.5">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            This house already has confirmed payments. Payments made while debts were simplified may not match a direct debt between the same two people, so a pair can look different after switching. Everyone&apos;s overall total stays the same.
          </p>
        </div>
      )}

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
        {pending ? "Saving..." : "Save"}
      </button>
    </form>
  );
}
