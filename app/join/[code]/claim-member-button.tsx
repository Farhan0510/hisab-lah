"use client";

import {
  useState,
  useTransition,
} from "react";

import { claimMember } from "./actions";

export default function ClaimMemberButton({
  memberId,
  memberName,
  inviteCode,
}: {
  memberId: string;
  memberName: string;
  inviteCode: string;
}) {
  const [
    confirming,
    setConfirming,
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

  function handleClaim() {
    setError(null);

    startTransition(
      async () => {
        const result =
          await claimMember(
  memberId,
  inviteCode
);

        if (
          result?.error
        ) {
          setError(
            result.error
          );
        }
      }
    );
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() =>
          setConfirming(
            true
          )
        }
        className="w-full rounded-[14px] bg-[var(--accent)] py-3 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
      >
        This is me
      </button>
    );
  }

  return (
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-4">
      <p className="text-sm font-semibold">
        Claim {memberName}?
      </p>

      <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
        Old expenses and balances assigned to this roommate will be linked to your account.
      </p>

      {error && (
        <div className="mt-3 rounded-[12px] bg-[var(--danger-soft)] px-3 py-2.5">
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
            handleClaim
          }
          className="rounded-[12px] bg-[var(--accent)] py-3 text-xs font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {pending
            ? "Joining..."
            : "Yes, this is me"}
        </button>

        <button
          type="button"
          disabled={
            pending
          }
          onClick={() => {
            setError(null);

            setConfirming(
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