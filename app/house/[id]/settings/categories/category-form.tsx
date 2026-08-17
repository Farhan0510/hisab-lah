"use client";

import {
  useActionState,
  useState,
} from "react";

import { createCategory } from "./actions";

const initialState = {
  error: null as string | null,
  success: null as string | null,
};

const EMOJIS = [
  "🍜",
  "🍔",
  "☕",
  "🛒",
  "🚗",
  "🎉",
  "🎬",
  "🧹",
  "💡",
  "📦",
];

export default function CategoryForm({
  houseId,
}: {
  houseId: string;
}) {
  const [emoji, setEmoji] =
    useState("🍜");

  const boundAction =
    createCategory.bind(
      null,
      houseId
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
      className="space-y-4"
    >
      {state.error && (
        <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {state.success && (
        <div className="rounded-[14px] bg-[var(--accent-soft)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--accent)]">
            {state.success}
          </p>
        </div>
      )}

      <div>
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          Category name
        </label>

        <input
          name="name"
          maxLength={40}
          required
          placeholder="Mamak"
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-[var(--text-muted)]">
          Emoji
        </p>

        <input
          type="hidden"
          name="emoji"
          value={emoji}
        />

        <div className="grid grid-cols-5 gap-2">
          {EMOJIS.map(
            (item) => (
              <button
                key={item}
                type="button"
                onClick={() =>
                  setEmoji(item)
                }
                className={`rounded-[12px] border py-3 text-xl transition ${
                  emoji === item
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border)] bg-[var(--background)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                {item}
              </button>
            )
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending
          ? "Adding..."
          : "Add category"}
      </button>
    </form>
  );
}