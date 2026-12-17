"use client";

import { useState } from "react";
import { createHouse } from "./actions";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
} from "@/lib/currency";
import SubmitButton from "@/components/submit-button";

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

      <div>
        <label
          htmlFor="baseCurrency"
          className="mb-2 block text-xs font-medium text-[var(--text-muted)]"
        >
          House currency
        </label>

        <select
          id="baseCurrency"
          name="baseCurrency"
          defaultValue={DEFAULT_CURRENCY}
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        >
          {CURRENCIES.map((currency) => (
            <option
              key={currency.code}
              value={currency.code}
            >
              {currency.symbol} {currency.code} · {currency.name}
            </option>
          ))}
        </select>

        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          Balances and payments use this currency. It can only be changed while the house has no expenses.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowForm(false)}
          className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>

        <SubmitButton
          className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
          pendingText="Creating..."
        >
          Create house
        </SubmitButton>
      </div>
    </form>
  );
}