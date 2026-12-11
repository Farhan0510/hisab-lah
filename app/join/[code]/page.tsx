import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ClaimMemberButton from "./claim-member-button";
import {
  consumeRateLimit,
  getClientIp,
  RATE_LIMITED_PG_CODE,
} from "@/lib/rate-limit";

function initials(name: string) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function InviteMessage({
  label,
  title,
  body,
}: {
  label: string;
  title: string;
  body: string;
}) {
  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">

        {/* BRAND */}

        <div className="mt-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
            H
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Hisab Lah
          </p>
        </div>

        {/* MESSAGE */}

        <div className="mt-8 rounded-[18px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5">
          <p className="text-xs font-medium text-[var(--danger)]">
            {label}
          </p>

          <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.035em]">
            {title}
          </h1>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            {body}
          </p>
        </div>

        <Link
          href="/dashboard"
          className="mt-6 block rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}

export default async function JoinHousePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  const normalizedCode =
    code.trim().toUpperCase();

  const supabase =
    await createClient();

  // The invite lookup only needs the code, so it
  // runs alongside the auth check and the per-IP
  // limit; a blocked request never renders it.
  const [
    {
      data: { user },
    },
    {
      data: houseRows,
      error: houseError,
    },
    rateLimit,
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase.rpc(
      "get_house_by_invite_code",
      {
        lookup_code:
          normalizedCode,
      }
    ),

    getClientIp().then(
      (ip) =>
        consumeRateLimit(
          supabase,
          "invite",
          {
            ip,
          }
        )
    ),
  ]);

  if (!user) {
    redirect(
      `/login?next=${encodeURIComponent(
        `/join/${normalizedCode}`
      )}`
    );
  }

  if (
    !rateLimit.allowed ||
    houseError?.code ===
      RATE_LIMITED_PG_CODE
  ) {
    return (
      <InviteMessage
        label="Slow down"
        title="Too many attempts"
        body={
          rateLimit.message ||
          houseError?.message ||
          "Too many invite attempts. Please try again later."
        }
      />
    );
  }

  const house =
    houseRows?.[0] ?? null;

  if (!house) {
    return (
      <InviteMessage
        label="Invite unavailable"
        title="Invite not found"
        body="This house invite code is invalid or no longer available."
      />
    );
  }

  const {
    data: availableMembers = [],
    error: membersError,
  } = await supabase.rpc(
    "get_unclaimed_house_members",
    {
      lookup_house_id: house.id,
      lookup_code: normalizedCode,
    }
  );

  if (
    membersError?.code ===
    RATE_LIMITED_PG_CODE
  ) {
    return (
      <InviteMessage
        label="Slow down"
        title="Too many attempts"
        body={
          membersError.message
        }
      />
    );
  }

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-12">

        {/* BRAND */}

        <div>
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
            H
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Hisab Lah
          </p>
        </div>

        {/* HEADER */}

        <header className="mt-8">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            House invitation
          </p>

          <h1 className="mt-1 text-[30px] font-semibold tracking-[-0.04em]">
            Join {house.name}
          </h1>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Choose your existing roommate profile to link your previous expenses and balances to your account.
          </p>
        </header>

        {/* INVITE CODE */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">
            Invite code
          </p>

          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="font-mono text-lg font-semibold tracking-[0.12em] text-[var(--accent)]">
              {house.invite_code}
            </p>

            <span className="rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-1 text-[10px] font-medium text-[var(--accent)]">
              Valid invite
            </span>
          </div>
        </section>

        {/* ROOMMATES */}

        <section className="mt-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
                Which roommate are you?
              </h2>

              <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                Only unclaimed profiles are shown.
              </p>
            </div>

            <span className="shrink-0 text-xs text-[var(--text-muted)]">
              {availableMembers.length} available
            </span>
          </div>

          {availableMembers.length === 0 ? (
            <div className="mt-4 rounded-[18px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] p-5">
              <p className="text-sm font-semibold text-[var(--warning)]">
                No unclaimed roommates
              </p>

              <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
                Ask the house owner to add your roommate profile first, then reopen this invite.
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {availableMembers.map(
                (
                  member: {
                    id: string;
                    display_name: string;
                  },
                  index: number
                ) => (
                  <div
                    key={member.id}
                    className={`p-4 ${
                      index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[11px] font-semibold text-[var(--warning)]">
                        {initials(
                          member.display_name
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {member.display_name}
                        </p>

                        <p className="mt-0.5 text-xs text-[var(--warning)]">
                          Unclaimed
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <ClaimMemberButton
  memberId={member.id}
  memberName={
    member.display_name
  }
  inviteCode={
    normalizedCode
  }
/>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>

        {/* CANCEL */}

        <Link
          href="/dashboard"
          className="mt-7 block text-center text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          Cancel and return to dashboard
        </Link>
      </div>
    </main>
  );
}