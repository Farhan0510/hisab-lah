import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase =
    await createClient();

  const {
  data: { user },
} = await supabase.auth.getUser();

if (user) {
  const {
    data: memberships,
  } = await supabase
    .from("house_members")
    .select("house_id")
    .eq("user_id", user.id);

  if (
    memberships &&
    memberships.length === 1
  ) {
    redirect(
      `/house/${memberships[0].house_id}`
    );
  }

  redirect("/dashboard");
}

  return (
    <main className="min-h-screen bg-[var(--background)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-between px-5 py-8">
        <div>
          {/* BRAND */}

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
              H
            </div>

            <div>
              <h1 className="text-[18px] font-semibold tracking-[-0.02em]">
                Hisab Lah
              </h1>

              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Shared expenses made simple
              </p>
            </div>
          </div>

          {/* HERO */}

          <section className="mt-16">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
              For roommates
            </p>

            <h2 className="mt-3 text-[40px] font-semibold leading-[1.05] tracking-[-0.05em]">
              Stop wondering
              <br />
              who owes who.
            </h2>

            <p className="mt-5 max-w-sm text-[16px] leading-7 text-[var(--text-muted)]">
              Track rent, utilities, groceries and shared purchases in one
              place, then settle up without the awkward group-chat maths.
            </p>
          </section>

          {/* FEATURES */}

          <div className="mt-10 grid grid-cols-2 gap-2">
            <Feature
              emoji="🏠"
              title="House bills"
              text="Rent and utilities"
            />

            <Feature
              emoji="🛒"
              title="Shared spending"
              text="Food and groceries"
            />

            <Feature
              emoji="📷"
              title="Receipts"
              text="Keep proof attached"
            />

            <Feature
              emoji="💸"
              title="Balances"
              text="See who owes who"
            />
          </div>

          {/* SMALL VALUE LINE */}

          <div className="mt-5 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <p className="text-xs leading-5 text-[var(--text-muted)]">
              Equal, exact, percentage and share-based splits — plus recurring
              bills and payment tracking.
            </p>
          </div>
        </div>

        {/* ACTIONS */}

        <div className="space-y-2 pt-10">
          <Link
            href="/signup"
            className="block w-full rounded-[14px] bg-[var(--accent)] px-5 py-3.5 text-center text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
          >
            Get started
          </Link>

          <Link
            href="/login"
            className="block w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-5 py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
          >
            I already have an account
          </Link>

          <p className="pt-2 text-center text-[11px] text-[var(--text-muted)]">
            Made for shared homes, messy bills and that one roommate who
            always says “later lah”.
          </p>
        </div>
      </div>
    </main>
  );
}

function Feature({
  emoji,
  title,
  text,
}: {
  emoji: string;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="text-xl">
        {emoji}
      </div>

      <p className="mt-3 text-sm font-semibold">
        {title}
      </p>

      <p className="mt-1 text-[11px] leading-4 text-[var(--text-muted)]">
        {text}
      </p>
    </div>
  );
}