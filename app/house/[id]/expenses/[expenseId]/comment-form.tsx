"use client";

import {
  useActionState,
} from "react";

import {
  addExpenseComment,
} from "./comment-actions";

const initialState = {
  error: null as string | null,
};

export default function CommentForm({
  houseId,
  expenseId,
}: {
  houseId: string;
  expenseId: string;
}) {
  const boundAction =
    addExpenseComment.bind(
      null,
      houseId,
      expenseId
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundAction,
    initialState
  );

  return (
    <form
      action={formAction}
      className="space-y-3"
    >
      <textarea
        name="comment"
        rows={3}
        maxLength={500}
        required
        placeholder="Add a comment..."
        className="w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
      />

      {state.error && (
        <div className="rounded-[12px] bg-[var(--danger-soft)] px-3 py-2.5">
          <p className="text-xs text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[14px] bg-[var(--accent)] py-3 text-sm font-semibold text-[#0b0d10] disabled:opacity-60"
      >
        {pending
          ? "Posting..."
          : "Add comment"}
      </button>
    </form>
  );
}