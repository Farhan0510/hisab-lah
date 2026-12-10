import Link from "next/link";
import { signAvatarUrls } from "@/lib/signed-urls";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import AvatarForm from "@/app/house/[id]/settings/avatar-form";
import ProfileForm from "@/app/house/[id]/settings/profile-form";
import PasswordForm from "@/app/house/[id]/settings/password-form";
import LogoutButton from "@/app/house/[id]/settings/logout-button";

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

export default async function AccountSettingsPage() {
  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // PROFILE
  // =========================================

  const {
    data: profile,
  } = await supabase
    .from("profiles")
    .select(
      `
      display_name,
      avatar_url
      `
    )
    .eq("id", user.id)
    .maybeSingle();

  const displayName =
    profile?.display_name ||
    user.email ||
    "Hisab Lah user";

  // =========================================
  // AVATAR
  // =========================================

  let avatarSignedUrl:
    | string
    | null = null;

  if (profile?.avatar_url) {
    avatarSignedUrl =
      (
        await signAvatarUrls(
          supabase,
          user.id,
          [profile.avatar_url]
        )
      ).get(profile.avatar_url) ??
      null;
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-12">

        {/* BACK */}

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Dashboard
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            Hisab Lah
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Account
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Manage your profile and account security.
          </p>
        </header>

        {/* PROFILE SUMMARY */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Profile
          </p>

          <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">

            <div className="flex items-center gap-3 px-4 py-4">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
                {avatarSignedUrl ? (
                  <img
                    src={
                      avatarSignedUrl
                    }
                    alt={
                      displayName
                    }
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
            </div>

            {/* AVATAR */}

            <div className="border-t border-[var(--border)] px-4 py-4">
              <AvatarForm
                currentAvatarUrl={
                  avatarSignedUrl
                }
              />
            </div>

            {/* DISPLAY NAME */}

            <div className="border-t border-[var(--border)] px-4 py-4">
              <p className="mb-3 text-sm font-medium">
                Display name
              </p>

              <ProfileForm
                currentName={
                  displayName
                }
              />
            </div>
          </div>
        </section>

        {/* HOUSE SHORTCUT */}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Houses
          </p>

          <Link
            href="/dashboard"
            className="flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--accent-soft)] text-lg">
              🏠
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Manage houses
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Open a house, join one or create a new one
              </p>
            </div>

            <span className="text-[var(--text-muted)]">
              ›
            </span>
          </Link>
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
      </div>
    </main>
  );
}