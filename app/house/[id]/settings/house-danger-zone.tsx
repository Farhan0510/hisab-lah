"use client";

import {
  deleteHouse,
  leaveHouse,
} from "./actions";

export default function HouseDangerZone({
  houseId,
  houseName,
  isOwner,
}: {
  houseId: string;
  houseName: string;
  isOwner: boolean;
}) {
  if (isOwner) {
    return (
      <form
        action={deleteHouse.bind(
          null,
          houseId
        )}
        onSubmit={(event) => {
          const confirmed =
            window.confirm(
              `Delete "${houseName}"?\n\nThis will permanently delete this house and its data. This cannot be undone.`
            );

          if (!confirmed) {
            event.preventDefault();
          }
        }}
      >
        <button
          type="submit"
          className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm font-semibold text-[var(--danger)] transition hover:border-[var(--danger)]/50 active:scale-[0.99]"
        >
          Delete house
        </button>

        <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
          Permanently deletes this house and all of its shared data.
        </p>
      </form>
    );
  }

  return (
    <form
      action={leaveHouse.bind(
        null,
        houseId
      )}
      onSubmit={(event) => {
        const confirmed =
          window.confirm(
            `Leave "${houseName}"?\n\nYour previous expense history will stay in the house, but your account will no longer have access.`
          );

        if (!confirmed) {
          event.preventDefault();
        }
      }}
    >
      <button
        type="submit"
        className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm font-semibold text-[var(--danger)] transition hover:border-[var(--danger)]/50 active:scale-[0.99]"
      >
        Leave house
      </button>

      <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
        Your roommate profile and previous expense history will remain in the house.
      </p>
    </form>
  );
}