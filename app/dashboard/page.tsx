import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import CreateHouseForm from "./create-house-form";

function initials(name: string) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
  }>;
}) {
  const params = await searchParams;

  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // PROFILE
  // =========================================

  const { data: profile } =
    await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .single();

  const displayName =
    profile?.display_name ||
    user.email ||
    "HouseSplit user";

  // =========================================
  // CHECK IF USER ALREADY BELONGS TO A HOUSE
  // =========================================

  const { data: membership } =
    await supabase
      .from("house_members")
      .select("house_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

  if (membership?.house_id) {
    redirect(
      `/house/${membership.house_id}`
    );
  }

  // =========================================
  // NO HOUSE YET
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">
        {/* BRAND */}

        <div>
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
            H
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            HouseSplit
          </p>
        </div>

        {/* USER */}

        <header className="mt-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-semibold text-[var(--text-secondary)]">
              {initials(
                displayName
              )}
            </div>

            <div className="min-w-0">
              <p className="text-xs text-[var(--text-muted)]">
                Welcome
              </p>

              <h1 className="mt-0.5 truncate text-[26px] font-semibold tracking-[-0.035em]">
                {displayName}
              </h1>
            </div>
          </div>
        </header>

        {/* ERROR */}

        {params.error && (
          <div className="mt-6 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-sm text-[var(--danger)]">
              {params.error}
            </p>
          </div>
        )}

        {/* CREATE HOUSE */}

        <section className="mt-8 rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Get started
          </p>

          <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.025em]">
            Create your house
          </h2>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Create one shared space for rent, utilities, groceries and other household expenses.
          </p>

          <div className="mt-5">
            <CreateHouseForm />
          </div>
        </section>

        {/* INFO */}

        <div className="mt-5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            If someone invited you to an existing house, open their invite link instead of creating a new one.
          </p>
        </div>
      </div>
    </main>
  );
}