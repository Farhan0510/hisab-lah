"use client";

import {
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { deleteExpense } from "./actions";

export default function DeleteExpenseButton({
  houseId,
  expenseId,
  expenseTitle,
}: {
  houseId: string;
  expenseId: string;
  expenseTitle: string;
}) {
  const [
    showConfirm,
    setShowConfirm,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null);

  const [
    pending,
    startTransition,
  ] = useTransition();

  const router =
    useRouter();

  function handleDelete() {
    setError(null);

    startTransition(
      async () => {
        const result =
          await deleteExpense(
            houseId,
            expenseId
          );

        if (
          result.error
        ) {
          setError(
            result.error
          );
          return;
        }

        setShowConfirm(
          false
        );

        router.refresh();
      }
    );
  }

  if (!showConfirm) {
    return (
      <button
        type="button"
        onClick={() =>
          setShowConfirm(
            true
          )
        }
        className="text-sm font-medium text-[var(--danger)] transition hover:opacity-80"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="w-full rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-4">
      <p className="text-sm font-semibold text-[var(--danger)]">
        Delete expense?
      </p>

      <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
        Delete &quot;{expenseTitle}&quot; permanently? This cannot be undone.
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
          disabled={
            pending
          }
          onClick={
            handleDelete
          }
          className="rounded-[12px] bg-[var(--danger)] py-3 text-xs font-semibold text-[#0b0c0e] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {pending
            ? "Deleting..."
            : "Yes, delete"}
        </button>

        <button
          type="button"
          disabled={
            pending
          }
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