"use client";

import {
  useMemo,
  useState,
} from "react";

type Member = {
  id: string;
  display_name: string;
};

function initials(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  if (parts.length === 1) {
    return parts[0]
      .slice(0, 1)
      .toUpperCase();
  }

  return `${parts[0][0]}${
    parts[
      parts.length - 1
    ][0]
  }`.toUpperCase();
}

export default function GroceryMemberSelector({
  members,
  defaultSelectedIds,
  inputName = "memberIds",
  currentMemberId,
}: {
  members: Member[];
  defaultSelectedIds?: string[];
  inputName?: string;
  currentMemberId?: string;
}) {
  const initialIds =
    defaultSelectedIds ??
    members.map(
      (member) => member.id
    );

  const [
    selectedIds,
    setSelectedIds,
  ] = useState<Set<string>>(
    () =>
      new Set(initialIds)
  );

  const allIds = useMemo(
    () =>
      members.map(
        (member) =>
          member.id
      ),
    [members]
  );

  const allSelected =
    members.length > 0 &&
    selectedIds.size ===
      members.length;

  function toggleMember(
    memberId: string
  ) {
    setSelectedIds(
      (current) => {
        const next =
          new Set(current);

        if (
          next.has(memberId)
        ) {
          next.delete(
            memberId
          );
        } else {
          next.add(
            memberId
          );
        }

        return next;
      }
    );
  }

  function selectEveryone() {
    setSelectedIds(
      new Set(allIds)
    );
  }

  function clearEveryone() {
    setSelectedIds(
      new Set()
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[10px] text-[var(--text-muted)]">
          {selectedIds.size} of{" "}
          {members.length} selected
        </p>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={
              selectEveryone
            }
            disabled={
              allSelected
            }
            className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            Everyone
          </button>

          <button
            type="button"
            onClick={
              clearEveryone
            }
            disabled={
              selectedIds.size === 0
            }
            className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-[var(--border)]">
        {members.map(
          (
            member,
            index
          ) => {
            const selected =
              selectedIds.has(
                member.id
              );

            return (
              <label
                key={
                  member.id
                }
                className={`flex cursor-pointer items-center gap-3 px-3.5 py-3 transition ${
                  index > 0
                    ? "border-t border-[var(--border)]"
                    : ""
                } ${
                  selected
                    ? "bg-[var(--accent-soft)]"
                    : "bg-[var(--surface)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                <input
                  type="checkbox"
                  name={
                    inputName
                  }
                  value={
                    member.id
                  }
                  checked={
                    selected
                  }
                  onChange={() =>
                    toggleMember(
                      member.id
                    )
                  }
                  className="sr-only"
                />

                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                    selected
                      ? "border-[var(--accent)]/35 bg-[var(--accent)] text-[#0b0d10]"
                      : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)]"
                  }`}
                >
                  {initials(
                    member.display_name
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate text-sm ${
                      selected
                        ? "font-semibold text-[var(--text-primary)]"
                        : "font-medium text-[var(--text-secondary)]"
                    }`}
                  >
                    {
                      member.display_name
                    }
                  </p>

                  {member.id ===
                    currentMemberId && (
                    <p className="mt-0.5 text-[10px] text-[var(--accent)]">
                      You
                    </p>
                  )}
                </div>

                <span
                  className={`text-[10px] font-medium ${
                    selected
                      ? "text-[var(--accent)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {selected
                    ? "Selected"
                    : ""}
                </span>
              </label>
            );
          }
        )}
      </div>
    </div>
  );
}