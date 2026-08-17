"use client";

import { useState } from "react";
import { logout } from "./actions";

export default function LogoutButton() {
  const [loading, setLoading] =
    useState(false);

  async function handleLogout() {
    if (loading) return;

    setLoading(true);

    try {
      await logout();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] py-3 text-sm font-semibold text-[var(--danger)] transition hover:border-[var(--danger)]/50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading
        ? "Logging out..."
        : "Log out"}
    </button>
  );
}