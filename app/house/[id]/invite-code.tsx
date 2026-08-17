"use client";

import { useState } from "react";

export default function InviteCode({
  code,
}: {
  code: string;
}) {
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    await navigator.clipboard.writeText(code);

    setCopied(true);

    setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  if (!showCode) {
    return (
      <button
        type="button"
        onClick={() => setShowCode(true)}
        className="inline-flex rounded-[13px] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
      >
        Show invite code
      </button>
    );
  }

  return (
    <div className="rounded-[16px] border border-[var(--border)] bg-[var(--background)] p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Invite code
          </p>

          <p
            className="mt-1.5 text-xl font-semibold tracking-[0.08em] text-[var(--accent)]"
            style={{
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {code}
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={copyCode}
            className={`rounded-[12px] px-3 py-2 text-xs font-medium transition ${
              copied
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            {copied ? "Copied" : "Copy"}
          </button>

          <button
            type="button"
            onClick={() => setShowCode(false)}
            className="rounded-[12px] border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)]"
          >
            Hide
          </button>
        </div>
      </div>

      <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
        Share this code with a roommate so they can join and claim their profile.
      </p>
    </div>
  );
}