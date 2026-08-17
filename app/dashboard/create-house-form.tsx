"use client";

import { useState } from "react";
import { createHouse } from "./actions";

export default function CreateHouseForm() {
  const [showForm, setShowForm] = useState(false);

  if (!showForm) {
    return (
      <button
        type="button"
        onClick={() => setShowForm(true)}
        className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
      >
        + Create house
      </button>
    );
  }

  return (
    <form
      action={createHouse}
      className="space-y-4"
    >
      <div>
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          House name
        </label>

        <input
          name="houseName"
          type="text"
          required
          maxLength={80}
          placeholder="e.g. Gani Gani House"
          autoFocus
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowForm(false)}
          className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>

        <button
          type="submit"
          className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
        >
          Create house
        </button>
      </div>
    </form>
  );
}