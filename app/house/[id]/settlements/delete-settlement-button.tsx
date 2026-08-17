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
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const router = useRouter();

  async function handleDelete() {
    if (deleting) {
      return;
    }

    setDeleting(true);
    setError(null);

    try {
      const result = await deleteSettlement(
        houseId,
        settlementId
      );

      if (result?.error) {
        setError(result.error);
        return;
      }

      setShowConfirm(false);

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
      setDeleting(false);
    }
  }

  if (!showConfirm) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setShowConfirm(true);
        }}
        className="text-xs font-medium text-red-400"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-red-900 bg-red-950/30 p-4">
      <p className="font-medium text-red-300">
        Delete payment?
      </p>

      <p className="mt-1 text-sm text-slate-400">
        Delete {description}?
      </p>

      <p className="mt-2 text-xs text-slate-500">
        This will recalculate everyone&apos;s balances.
      </p>

      {error && (
        <div className="mt-3 rounded-lg border border-red-900 bg-red-950/40 p-3">
          <p className="text-sm text-red-300">
            {error}
          </p>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={deleting}
          onClick={handleDelete}
          className="flex-1 rounded-xl bg-red-500 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-700"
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
            setShowConfirm(false);
          }}
          className="rounded-xl border border-slate-700 px-4 py-3 text-slate-300 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}