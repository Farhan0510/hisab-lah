import Link from "next/link";
import { signAvatarUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import LogoutButton from "./logout-button";
import AddMemberForm from "../add-member-form";
import InviteCode from "../invite-code";
import BottomNav from "../bottom-nav";
import ProfileForm from "./profile-form";
import PasswordForm from "./password-form";
import RoommateControls from "./roommate-controls";
import HouseNameForm from "./house-name-form";
import HouseCurrencyForm from "./house-currency-form";
import SimplifyDebtsForm from "./simplify-debts-form";
import { getCurrency } from "@/lib/currency";
import AvatarForm from "./avatar-form";
import HouseDangerZone from "./house-danger-zone";
import {
  regenerateInviteCode,
} from "./actions";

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
    parts[parts.length - 1][0]
  }`.toUpperCase();
}

function QrIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="6" height="6" />
      <rect x="15" y="3" width="6" height="6" />
      <rect x="3" y="15" width="6" height="6" />
      <path d="M15 15h3v3h-3z" />
      <path d="M18 18h3v3" />
      <path d="M15 21h3" />
      <path d="M21 15v3" />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { count: confirmedPaymentCount },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        `
        id,
        name,
        invite_code,
        created_by,
        base_currency,
        simplify_debts
        `
      )
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id,
        role,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("settlements")
      .select("id", { count: "exact", head: true })
      .eq("house_id", id)
      .eq("status", "confirmed"),
  ]);

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE
  // =========================================

  if (!house) {
    redirect("/dashboard");
  }

  // =========================================
  // MEMBERS + CURRENT MEMBER
  // =========================================

  const members =
    membersData ?? [];

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember =
    members.find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  const isOwner =
    house.created_by === user.id;

    // =========================================
// MEMBER AVATARS + OWN PROFILE (parallel)
// =========================================

const linkedUserIds =
  members
    .map(
      (member) =>
        member.user_id
    )
    .filter(
      (
        userId
      ): userId is string =>
        Boolean(userId)
    );

const [
  memberProfiles,
  { data: profile },
] = await Promise.all([
  linkedUserIds.length > 0
    ? supabase
        .from("profiles")
        .select(
          `
          id,
          avatar_url
          `
        )
        .in(
          "id",
          linkedUserIds
        )
        .then(
          ({ data }) =>
            (data ?? []) as {
              id: string;
              avatar_url: string | null;
            }[]
        )
    : Promise.resolve([]),

  supabase
    .from("profiles")
    .select(
      "display_name, avatar_url"
    )
    .eq("id", user.id)
    .maybeSingle(),
]);

const avatarPathByUserId =
  new Map(
    memberProfiles.map(
      (profile) => [
        profile.id,
        profile.avatar_url,
      ]
    )
  );

const avatarUrlByMemberId =
  new Map<
    string,
    string
  >();

// One request for all avatars; URLs are reused per
// viewer so the browser can cache the images.
const signedAvatarUrls =
  await signAvatarUrls(
    supabase,
    user.id,
    [...avatarPathByUserId.values()]
  );

for (
  const member of members
) {
  if (!member.user_id) {
    continue;
  }

  const avatarPath =
    avatarPathByUserId.get(
      member.user_id
    );

  if (!avatarPath) {
    continue;
  }

  const signedUrl =
    signedAvatarUrls.get(
      avatarPath
    );

  if (signedUrl) {
    avatarUrlByMemberId.set(
      member.id,
      signedUrl
    );
  }
}

  // =========================================
  // PROFILE (fetched above)
  // =========================================

  const displayName =
    profile?.display_name ||
    currentMember.display_name;

    let avatarSignedUrl:
  | string
  | null = null;

if (profile?.avatar_url) {
  // Usually a cache hit: the member batch above
  // already signed this path for this viewer.
  const signedUrl = (
    await signAvatarUrls(
      supabase,
      user.id,
      [profile.avatar_url]
    )
  ).get(profile.avatar_url);

  if (signedUrl) {
    avatarSignedUrl =
      signedUrl;
  }
}

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Settings
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Manage your account, roommates and house.
          </p>
        </header>

        {/* MY ACCOUNT */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            My account
          </p>

          <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center gap-3 px-4 py-4">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
  {avatarSignedUrl ? (
    <img
      src={avatarSignedUrl}
      alt={displayName}
      className="h-full w-full object-cover"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-[var(--text-secondary)]">
      {initials(
        displayName
      )}
    </div>
  )}
</div>

              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {displayName}
                </p>

                <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                  {user.email}
                </p>
              </div>

              {currentMember.role === "owner" && (
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent)]">
                  Owner
                </span>
              )}
            </div>

<div className="border-t border-[var(--border)] px-4 py-4">
  <AvatarForm
    currentAvatarUrl={
      avatarSignedUrl
    }
  />
</div>

            <div className="border-t border-[var(--border)] px-4 py-4">
              <p className="mb-3 text-sm font-medium">
                Display name
              </p>

              <ProfileForm
                currentName={displayName}
              />
            </div>

            <Link
              href={`/house/${id}/payment-method`}
              className="flex items-center gap-3 border-t border-[var(--border)] px-4 py-4 transition hover:bg-[var(--surface-hover)]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-[var(--accent)]">
                <QrIcon />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  My payment QR
                </p>

                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  DuitNow, Maybank, TNG or other
                </p>
              </div>

              <span className="text-[var(--text-muted)]">
                ›
              </span>
            </Link>
          </div>
        </section>

        {/* INVITE */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Invite roommates
          </p>

          <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-sm font-semibold">
              House invite
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              Share this invite so roommates can join and claim their existing profile.
            </p>

            <div className="mt-4">
              <InviteCode
  code={house.invite_code}
  houseId={id}
  isOwner={isOwner}
  regenerateAction={
    regenerateInviteCode
  }
/>
            </div>
          </div>
        </section>

        {/* ROOMMATES */}

        <section className="mt-7">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Roommates
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {members.length}{" "}
                {members.length === 1
                  ? "member"
                  : "members"}
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="mt-3">
              <AddMemberForm
                houseId={id}
              />
            </div>
          )}

          <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            {members.map(
              (member, index) => {
                const linked =
                  Boolean(
                    member.user_id
                  );

                return (
                  <div
                    key={member.id}
                    className={`px-4 py-4 ${
                      index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-3">

                      {/* AVATAR */}

                      <div
  className={`h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[var(--surface-raised)] ${
    linked
      ? "border border-[var(--border)]"
      : "border border-dashed border-[var(--warning)]"
  }`}
>
  {avatarUrlByMemberId.get(
    member.id
  ) ? (
    <img
      src={
        avatarUrlByMemberId.get(
          member.id
        )!
      }
      alt={
        member.display_name
      }
      className="h-full w-full object-cover"
    />
  ) : (
    <div
      className={`flex h-full w-full items-center justify-center text-xs font-semibold ${
        linked
          ? "text-[var(--text-secondary)]"
          : "text-[var(--warning)]"
      }`}
    >
      {initials(
        member.display_name
      )}
    </div>
  )}
</div>

                      {/* MEMBER */}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {member.display_name}
                          </p>

                          {member.user_id ===
                            user.id && (
                            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                              You
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5">
                          {linked ? (
                            <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                              Linked
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                              Unclaimed
                            </span>
                          )}
                        </div>
                      </div>

                      {/* OWNER */}

                      {member.role ===
                        "owner" && (
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
                          Owner
                        </span>
                      )}
                    </div>

                    {/* OWNER CONTROLS */}

                    {isOwner &&
                      !member.user_id &&
                      member.role !==
                        "owner" && (
                        <div className="mt-3 border-t border-[var(--border)] pt-3">
                          <RoommateControls
                            houseId={id}
                            memberId={
                              member.id
                            }
                            currentName={
                              member.display_name
                            }
                          />
                        </div>
                      )}
                  </div>
                );
              }
            )}
          </div>

          {!isOwner && (
            <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
              Only the house owner can add or manage placeholder roommates.
            </p>
          )}
        </section>

        {/* HOUSE */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            House
          </p>

          <Link
  href="/dashboard"
  className="mb-3 flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
>
  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-lg">
    🏠
  </div>

  <div className="min-w-0 flex-1">
    <p className="text-sm font-medium">
      Switch house
    </p>

    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
      Open another house or create a new one
    </p>
  </div>

  <span className="text-[var(--text-muted)]">
    ›
  </span>
</Link>

          <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-sm font-medium">
              House name
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {house.name}
            </p>

            {isOwner ? (
              <div className="mt-4">
                <HouseNameForm
                  houseId={id}
                  currentName={house.name}
                />
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Only the house owner can change the house name.
              </p>
            )}
          </div>

          <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-sm font-medium">
              House currency
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {getCurrency(house.base_currency).symbol}{" "}
              {getCurrency(house.base_currency).code} ·{" "}
              {getCurrency(house.base_currency).name}
            </p>

            {isOwner ? (
              <div className="mt-4">
                <HouseCurrencyForm
                  houseId={id}
                  currentCurrency={house.base_currency ?? "MYR"}
                />

                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Can only be changed while the house has no expenses, payments, recurring bills or grocery runs.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Only the house owner can change the house currency.
              </p>
            )}
          </div>

          <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-sm font-medium">
              Simplify debts
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Off: you pay back exactly who paid for you. On: debts are rearranged across the house so fewer payments are needed.
            </p>

            {isOwner ? (
              <div className="mt-4">
                <SimplifyDebtsForm
                  houseId={id}
                  simplifyDebts={Boolean(house.simplify_debts)}
                  hasConfirmedPayments={(confirmedPaymentCount ?? 0) > 0}
                />
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                {house.simplify_debts ? "Currently on." : "Currently off."} Only the house owner can change this.
              </p>
            )}
          </div>
                    <Link
            href={`/house/${id}/settings/categories`}
            className="mt-3 flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-lg">
              🏷️
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Expense categories
              </p>

              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Add custom categories for this house
              </p>
            </div>

            <span className="text-[var(--text-muted)]">
              ›
            </span>
          </Link>
        </section>

        {/* DATA */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Data
          </p>

          <Link
            href={`/house/${id}/export`}
            className="flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-[var(--accent)]">
              <ExportIcon />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Export house data
              </p>

              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Expenses, payments, bills and roommates
              </p>
            </div>

            <span className="text-[var(--text-muted)]">
              ›
            </span>
          </Link>
        </section>

        {/* DANGER ZONE */}

<section className="mt-7">
  <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
    Danger zone
  </p>

  <div className="rounded-[18px] border border-[var(--danger)]/20 bg-[var(--surface)] p-4">
    <HouseDangerZone
      houseId={id}
      houseName={house.name}
      isOwner={isOwner}
    />
  </div>
</section>

        {/* SECURITY */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Security
          </p>

          <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            <div className="px-4 py-4">
              <p className="text-sm font-medium">
                Signed in as
              </p>

              <p className="mt-1 break-all text-xs text-[var(--text-muted)]">
                {user.email}
              </p>
            </div>

            <div className="border-t border-[var(--border)] px-4 py-4">
              <p className="mb-3 text-sm font-medium">
                Change password
              </p>

              <PasswordForm />
            </div>

            <div className="border-t border-[var(--border)] px-4 py-4">
              <LogoutButton />
            </div>
          </div>
        </section>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}