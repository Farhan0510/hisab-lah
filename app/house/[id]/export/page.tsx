import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";
import { rateLimitMessage } from "@/lib/rate-limit";

function DownloadIcon() {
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

const individualExports = [
  {
    type: "expenses",
    title: "Expenses",
    description:
      "Amounts, categories, payer, dates and notes.",
  },
  {
    type: "expense-splits",
    title: "Expense splits",
    description:
      "Who was included and how much each roommate owed.",
  },
  {
    type: "expense-items",
    title: "Expense items",
    description:
      "Line items, quantities and totals from itemized expenses.",
  },
  {
    type: "expense-item-splits",
    title: "Item splits",
    description:
      "Who shared each item and how much they owed for it.",
  },
  {
    type: "payments",
    title: "Payments",
    description:
      "Repayments recorded between roommates.",
  },
  {
    type: "recurring",
    title: "Recurring bills",
    description:
      "Amounts, frequency, payer and next due dates.",
  },
  {
    type: "recurring-splits",
    title: "Recurring bill splits",
    description:
      "Participants and stored split values.",
  },
  {
    type: "roommates",
    title: "Roommates",
    description:
      "Names, roles and account-link status.",
  },
  {
    type: "activity",
    title: "Activity log",
    description:
      "Creates, edits, deletes and other recorded changes.",
  },
];

export default async function ExportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    rate_limited?: string;
  }>;
}) {
  const { id } = await params;

  const {
    rate_limited: rateLimited,
  } = await searchParams;

  const rateLimitedSeconds =
    Number(rateLimited);

  const rateLimitError =
    rateLimited !== undefined &&
    Number.isFinite(
      rateLimitedSeconds
    )
      ? rateLimitMessage(
          "export",
          Math.max(
            0,
            rateLimitedSeconds
          )
        )
      : null;

  const supabase =
    await createClient();

  // =========================================
  // USER + HOUSE + MEMBERSHIP (one round trip)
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
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        `
        id,
        name
        `
      )
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select("id, user_id")
      .eq("house_id", id),
  ]);

  if (!user) {
    redirect("/login");
  }

  if (!house) {
    redirect("/dashboard");
  }

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember = (
    membersData ?? []
  ).find(
    (member) =>
      member.user_id ===
      user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/settings`}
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
            Export data
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Download house records for backup, review or use
            in Excel and Google Sheets.
          </p>
        </header>

        {rateLimitError && (
          <div
            role="alert"
            className="mt-5 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3"
          >
            <p className="text-sm text-[var(--danger)]">
              {rateLimitError}
            </p>
          </div>
        )}

        {/* EXPORT ALL */}

        <section className="mt-6">
          <a
            href={`/house/${id}/export/all`}
            className="block rounded-[18px] border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-4 transition active:scale-[0.99]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent)] text-[#0b0d10]">
                <DownloadIcon />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  Export all house data
                </p>

                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  Download all available records together as
                  one ZIP file.
                </p>
              </div>

              <span className="text-[var(--accent)]">
                ›
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {[
                "Expenses",
                "Splits",
                "Items",
                "Item splits",
                "Payments",
                "Recurring",
                "Roommates",
                "Activity",
              ].map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-[var(--accent)]/20 bg-[var(--background)]/40 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]"
                >
                  {item}
                </span>
              ))}
            </div>
          </a>
        </section>

        {/* INDIVIDUAL FILES */}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Individual files
            </p>

            <span className="text-xs text-[var(--text-muted)]">
              CSV
            </span>
          </div>

          <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            {individualExports.map(
              (item, index) => (
                <a
                  key={item.type}
                  href={`/house/${id}/export/${item.type}`}
                  className={`flex items-center gap-3 px-4 py-4 transition hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] ${
                    index > 0
                      ? "border-t border-[var(--border)]"
                      : ""
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--surface-raised)] text-[var(--accent)]">
                    <DownloadIcon />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {item.title}
                    </p>

                    <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                      {item.description}
                    </p>
                  </div>

                  <span className="shrink-0 text-[var(--text-muted)]">
                    ›
                  </span>
                </a>
              )
            )}
          </div>
        </section>

        {/* INFO */}

        <div className="mt-5 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            All linked roommates can export house data.
            Receipt images and payment QR images are not
            included in CSV exports.
          </p>
        </div>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}