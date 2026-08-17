"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteSettlement } from "./actions";

export default function DeleteSettlementButton({
  houseId,
  settlementId,
  description,
}: {
  houseId: string;
  settlementId: string;
  description: string;
}) {
  const [showConfirm, setShowConfirm] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [deleting, setDeleting] =
    useState(false);

  const router = useRouter();

  async function handleDelete() {
    if (deleting) {
      return;
    }

    setDeleting(true);
    setError(null);

    try {
      const result =
        await deleteSettlement(
          houseId,
          settlementId
        );

      if (result?.error) {
        setError(
          result.error
        );
        return;
      }

      setShowConfirm(
        false
      );

      router.refresh();
    } catch (err) {
      console.error(
        "Delete settlement failed:",
        err
      );

      setError(
        "Something went wrong while deleting the payment."
      );
    } finally {
      setDeleting(
        false
      );
    }
  }

  if (!showConfirm) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setShowConfirm(
            true
          );
        }}
        className="text-xs font-medium text-[var(--danger)] transition hover:opacity-80"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="w-full rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-4">
      <p className="text-sm font-semibold text-[var(--danger)]">
        Delete payment?
      </p>

      <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
        Delete {description}?
      </p>

      <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
        This will recalculate everyone&apos;s balances.
      </p>

      {error && (
        <div className="mt-3 rounded-[12px] border border-[var(--danger)]/20 bg-[var(--background)] px-3 py-2.5">
          <p className="text-xs text-[var(--danger)]">
            {error}
          </p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={deleting}
          onClick={
            handleDelete
          }
          className="rounded-[12px] bg-[var(--danger)] py-3 text-xs font-semibold text-[#0b0c0e] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {deleting
            ? "Deleting..."
            : "Yes, delete"}
        </button>

        <button
          type="button"
          disabled={deleting}
          onClick={() => {
            setError(null);

            setShowConfirm(
              false
            );
          }}
          className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] py-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}