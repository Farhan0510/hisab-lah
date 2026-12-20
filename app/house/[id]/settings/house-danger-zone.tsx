"use client";

import {
  useState,
  useTransition,
} from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";

import {
  deleteHouse,
  leaveHouse,
} from "./actions";

export default function HouseDangerZone({
  houseId,
  houseName,
  isOwner,
}: {
  houseId: string;
  houseName: string;
  isOwner: boolean;
}) {
  const [open, setOpen] =
    useState(false);

  const [pending, startTransition] =
    useTransition();

  const [error, setError] =
    useState<string | null>(null);

  function run() {
    setError(null);

    // The action redirects on success. Keep the dialog open
    // (buttons disabled) until the navigation happens, so the
    // action can't be triggered twice.
    startTransition(async () => {
      try {
        const result = isOwner
          ? await deleteHouse(houseId)
          : await leaveHouse(houseId);

        if (result?.error) {
          setError(result.error);
          setOpen(false);
        }
      } catch (caught) {
        // redirect() resolves as a navigation, not an error.
        if (
          caught instanceof Error &&
          /NEXT_REDIRECT/.test(caught.message)
        ) {
          throw caught;
        }

        setError(
          "Something went wrong. Please try again."
        );
        setOpen(false);
      }
    });
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => setOpen(true)}
        className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm font-semibold text-[var(--danger)] transition hover:border-[var(--danger)]/50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isOwner
          ? "Delete house"
          : "Leave house"}
      </button>

      <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
        {isOwner
          ? "Permanently deletes this house and all of its shared data."
          : "Your roommate profile and previous expense history will remain in the house."}
      </p>

      {error && (
        <p
          role="alert"
          className="mt-2 text-xs text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      <ConfirmDialog
        open={open}
        variant="danger"
        pending={pending}
        title={
          isOwner
            ? `Delete "${houseName}"?`
            : `Leave "${houseName}"?`
        }
        description={
          isOwner
            ? "This will permanently delete this house and its data. This cannot be undone."
            : "Your previous expense history will stay in the house, but your account will no longer have access."
        }
        confirmLabel={
          isOwner
            ? "Delete house"
            : "Leave house"
        }
        onCancel={() => setOpen(false)}
        onConfirm={run}
      />
    </div>
  );
}
