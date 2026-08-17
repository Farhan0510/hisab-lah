"use client";

import { useState, useTransition } from "react";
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
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pending, startTransition] = useTransition();

  const router = useRouter();

  function handleDelete() {
    setError(null);

    startTransition(async () => {
      const result = await deleteExpense(
        houseId,
        expenseId
      );

      if (result.error) {
        setError(result.error);
        return;
      }

      setShowConfirm(false);
      router.refresh();
    });
  }

  if (!showConfirm) {
    return (
      <button
        type="button"
        onClick={() => setShowConfirm(true)}
        className="text-sm font-medium text-red-400"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-red-900 bg-red-950/30 p-4">
      <p className="font-medium text-red-300">
        Delete expense?
      </p>

      <p className="mt-1 text-sm text-slate-400">
        Delete &quot;{expenseTitle}&quot; permanently?
      </p>

      {error && (
        <p className="mt-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={handleDelete}
          className="flex-1 rounded-xl bg-red-500 py-3 font-semibold text-white disabled:bg-slate-700"
        >
          {pending ? "Deleting..." : "Yes, delete"}
        </button>

        <button
          type="button"
          disabled={pending}
          onClick={() => setShowConfirm(false)}
          className="rounded-xl border border-slate-700 px-4 py-3 text-slate-300"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}