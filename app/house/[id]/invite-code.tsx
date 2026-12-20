"use client";

import { useState } from "react";

import { useConfirm } from "@/components/confirm-dialog";

export default function InviteCode({
  code,
  houseId,
  isOwner,
  regenerateAction,
}: {
  code: string;
  houseId: string;
  isOwner: boolean;
  regenerateAction: (
    houseId: string
  ) => Promise<
    { error: string } | undefined
  >;
}) {
  const [showCode, setShowCode] =
    useState(false);

  const [copiedCode, setCopiedCode] =
    useState(false);

  const [copiedLink, setCopiedLink] =
    useState(false);

  const [regenerating, setRegenerating] =
    useState(false);

  const [regenerateError, setRegenerateError] =
    useState<string | null>(null);

  const { confirm, dialog } =
    useConfirm();

  const inviteLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/join/${code}`
      : `/join/${code}`;

  async function copyCode() {
    await navigator.clipboard.writeText(
      code
    );

    setCopiedCode(true);

    setTimeout(() => {
      setCopiedCode(false);
    }, 1500);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(
      inviteLink
    );

    setCopiedLink(true);

    setTimeout(() => {
      setCopiedLink(false);
    }, 1500);
  }

  async function regenerate() {
    await confirm(
      {
        title:
          "Generate a new invite code?",
        description:
          "The current invite link will stop working.",
        confirmLabel:
          "Generate new code",
        variant: "danger",
      },
      async () => {
        setRegenerating(true);
        setRegenerateError(null);

        try {
          const result =
            await regenerateAction(
              houseId
            );

          if (result?.error) {
            setRegenerateError(
              result.error
            );
          }
        } catch {
          setRegenerateError(
            "Could not regenerate invite code."
          );
        } finally {
          setRegenerating(false);
        }
      }
    );
  }

  return (
    <div className="space-y-3">
      {dialog}

      <button
        type="button"
        onClick={copyLink}
        className={`w-full rounded-[13px] px-4 py-3 text-sm font-semibold transition active:scale-[0.99] ${
          copiedLink
            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
            : "bg-[var(--accent)] text-[#0b0d10]"
        }`}
      >
        {copiedLink
          ? "Invite link copied"
          : "Copy invite link"}
      </button>

      {!showCode ? (
        <button
          type="button"
          onClick={() =>
            setShowCode(true)
          }
          className="w-full rounded-[13px] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Show invite code
        </button>
      ) : (
        <div className="rounded-[16px] border border-[var(--border)] bg-[var(--background)] p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Invite code
              </p>

              <p
                className="mt-1.5 text-xl font-semibold tracking-[0.08em] text-[var(--accent)]"
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                {code}
              </p>
            </div>

            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={
                  copyCode
                }
                className={`rounded-[12px] px-3 py-2 text-xs font-medium transition ${
                  copiedCode
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                {copiedCode
                  ? "Copied"
                  : "Copy"}
              </button>

              <button
                type="button"
                onClick={() =>
                  setShowCode(
                    false
                  )
                }
                className="rounded-[12px] border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)]"
              >
                Hide
              </button>
            </div>
          </div>

          <p className="mt-3 break-all text-[10px] leading-5 text-[var(--text-muted)]">
            {inviteLink}
          </p>
        </div>
      )}

      {isOwner && (
        <button
          type="button"
          disabled={regenerating}
          onClick={regenerate}
          className="w-full rounded-[13px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--warning)] transition active:scale-[0.99] disabled:opacity-50"
        >
          {regenerating
            ? "Generating new code..."
            : "Regenerate invite code"}
        </button>
      )}

      {regenerateError && (
        <p
          role="alert"
          className="text-xs text-[var(--danger)]"
        >
          {regenerateError}
        </p>
      )}

      <p className="text-xs leading-5 text-[var(--text-muted)]">
        Share the invite link with a roommate so they can join and claim their existing profile.
      </p>
    </div>
  );
}