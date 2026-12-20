"use client";

import {
  useActionState,
  useState,
} from "react";

import { useConfirm } from "@/components/confirm-dialog";

import {
  deletePlaceholder,
  renamePlaceholder,
  type RoommateActionState,
} from "./roommate-actions";

const initialState: RoommateActionState = {
  error: null,
  success: null,
};

export default function RoommateControls({
  houseId,
  memberId,
  currentName,
}: {
  houseId: string;
  memberId: string;
  currentName: string;
}) {
  const [editing, setEditing] =
    useState(false);

  const [removing, setRemoving] =
    useState(false);

  const [removeError, setRemoveError] =
    useState<string | null>(null);

  const { confirm, dialog } =
    useConfirm();

  const boundRename =
    renamePlaceholder.bind(
      null,
      houseId,
      memberId
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundRename,
    initialState
  );

  async function handleDelete() {
    await confirm(
      {
        title: `Remove ${currentName}?`,
        description:
          "This is only allowed if they have no expense or payment history.",
        confirmLabel: "Remove",
        variant: "danger",
      },
      async () => {
        setRemoving(true);
        setRemoveError(null);

        try {
          const result =
            await deletePlaceholder(
              houseId,
              memberId
            );

          if (result?.error) {
            setRemoveError(
              result.error
            );
          }
        } catch {
          setRemoveError(
            "Could not remove roommate."
          );
        } finally {
          setRemoving(false);
        }
      }
    );
  }

  if (!editing) {
    return (
      <div>
      {dialog}

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() =>
            setEditing(true)
          }
          className="text-xs font-medium text-[var(--accent)] transition hover:text-[var(--accent-strong)]"
        >
          Rename
        </button>

        <button
          type="button"
          disabled={removing}
          onClick={handleDelete}
          className="text-xs font-medium text-[var(--danger)] disabled:opacity-50"
        >
          {removing
            ? "Removing..."
            : "Remove"}
        </button>
      </div>

      {removeError && (
        <p
          role="alert"
          className="mt-2 text-xs text-[var(--danger)]"
        >
          {removeError}
        </p>
      )}
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="space-y-3"
    >
      <input
        name="displayName"
        defaultValue={currentName}
        minLength={2}
        maxLength={50}
        required
        aria-label="Roommate name"
        className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-3.5 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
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

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            setEditing(false)
          }
          className="rounded-[13px] border border-[var(--border)] bg-[var(--surface-raised)] py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={pending}
          className="rounded-[13px] bg-[var(--accent)] py-2.5 text-xs font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {pending
            ? "Saving..."
            : "Save"}
        </button>
      </div>
    </form>
  );
}