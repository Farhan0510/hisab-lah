"use client";

import { useState } from "react";
import { addMember } from "./actions";
import SubmitButton from "@/components/submit-button";

export default function AddMemberForm({
  houseId,
}: {
  houseId: string;
}) {
  const [showForm, setShowForm] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  if (!showForm) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setShowForm(true);
        }}
        className="text-sm font-medium text-[var(--accent)] transition hover:text-[var(--accent-strong)]"
      >
        + Add
      </button>
    );
  }

  const addMemberAction =
    addMember.bind(
      null,
      houseId
    );

  return (
    <div className="mt-3 w-full rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4">
      <form
        action={async (
          formData
        ) => {
          const result =
            await addMemberAction(
              formData
            );

          if (result?.error) {
            setError(
              result.error
            );

            return;
          }

          setShowForm(
            false
          );
        }}
        className="space-y-3"
      >
        <div>
          <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
            Roommate name
          </label>

          <input
            name="displayName"
            type="text"
            required
            minLength={2}
            maxLength={50}
            placeholder="e.g. Hadi"
            className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] bg-[var(--danger-soft)] px-3 py-2.5"
          >
            <p className="text-xs text-[var(--danger)]">
              {error}
            </p>
          </div>
        )}

        <p className="text-xs leading-5 text-[var(--text-muted)]">
          This creates an unclaimed roommate profile. They can link it to their account later using the house invite.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              setShowForm(
                false
              )
            }
            className="rounded-[13px] border border-[var(--border)] bg-[var(--surface-raised)] py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>

          <SubmitButton
            className="rounded-[13px] bg-[var(--accent)] py-2.5 text-xs font-semibold text-[#0b0d10] transition active:scale-[0.99]"
            pendingText="Adding..."
          >
            Add roommate
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}