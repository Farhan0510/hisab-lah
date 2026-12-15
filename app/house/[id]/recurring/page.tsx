import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";


function frequencyLabel(value: string) {
  if (value === "weekly") return "Weekly";
  if (value === "monthly") return "Monthly";
  if (value === "yearly") return "Yearly";

  return value;
}

function builtInCategoryEmoji(category: string) {
  const icons: Record<string, string> = {
    rent: "🏠",
    electricity: "⚡",
    water: "💧",
    wifi: "📶",
    food: "🍔",
    groceries: "🛒",
    transport: "🚗",
    household: "🧹",
    other: "📦",
  };

  return icons[category] || null;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

export default async function RecurringBillsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase =
    await createClient();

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
    {
      data: customCategoriesData,
    },
    { data: billsData },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        "id, name, created_by, base_currency"
      )
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("house_categories")
      .select(
        `
        id,
        name,
        emoji
        `
      )
      .eq("house_id", id),

    supabase
      .from("recurring_bills")
      .select(
        `
        id,
        title,
        category,
        amount,
        currency,
        paid_by,
        frequency,
        next_due_date,
        notes,
        is_active,
        split_method,
        created_by,
        created_at
        `
      )
      .eq("house_id", id)
      .order("is_active", {
        ascending: false,
      })
      .order("next_due_date", {
        ascending: true,
      }),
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

  const money = (amount: number) =>
    formatMoney(amount, house.base_currency);

  // =========================================
  // MEMBERS
  // =========================================
  const members =
    membersData ?? [];

  const currentMember =
    members.find(
      (member) =>
        member.user_id === user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

  const customCategoryEmojiMap =
    new Map(
      customCategories.map(
        (category) => [
          category.name
            .trim()
            .toLowerCase(),
          category.emoji,
        ]
      )
    );

  function categoryEmoji(
    category: string
  ) {
    const builtIn =
      builtInCategoryEmoji(
        category
      );

    if (builtIn) {
      return builtIn;
    }

    return (
      customCategoryEmojiMap.get(
        category
          .trim()
          .toLowerCase()
      ) || "📦"
    );
  }

  // =========================================
  // RECURRING BILLS
  // =========================================

  const bills =
    billsData ?? [];

  const activeBills =
    bills.filter(
      (bill) => bill.is_active
    );

  const pausedBills =
    bills.filter(
      (bill) => !bill.is_active
    );

  // Bills can be in different currencies, so totals are kept
  // per currency and never added across currencies.
  const activeTotals: Record<
    string,
    number
  > = {};

  for (const bill of activeBills) {
    const code =
      bill.currency ||
      house.base_currency;

    activeTotals[code] =
      (activeTotals[code] || 0) +
      Number(bill.amount);
  }

  const totalActiveAmountLabel =
    Object.entries(activeTotals)
      .sort(([a], [b]) =>
        a === house.base_currency
          ? -1
          : b === house.base_currency
          ? 1
          : a.localeCompare(b)
      )
      .map(([code, total]) =>
        formatMoney(total, code)
      )
      .join(" + ") ||
    formatMoney(
      0,
      house.base_currency
    );

  const today =
    new Date();

  today.setHours(
    0,
    0,
    0,
    0
  );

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

          <div className="mt-1 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-semibold tracking-[-0.035em]">
                Recurring bills
              </h1>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Track regular household costs.
              </p>
            </div>

            <Link
              href={`/house/${id}/recurring/new`}
              className="mb-1 shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[#0b0d10] transition active:scale-95"
            >
              + Add
            </Link>
          </div>
        </header>

        {/* SUMMARY */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
            <div className="pr-4">
              <p className="text-xs text-[var(--text-muted)]">
                Active bills
              </p>

              <p className="mt-1.5 text-xl font-semibold">
                {activeBills.length}
              </p>
            </div>

            <div className="pl-4">
              <p className="text-xs text-[var(--text-muted)]">
                Scheduled amount
              </p>

              <p
                className="mt-1.5 text-xl font-semibold"
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                {totalActiveAmountLabel}
              </p>
            </div>
          </div>
        </section>

        {/* INFO */}

        <div className="mt-4 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            Recurring bills remind the house when regular costs are due. You can create the actual expense from each bill.
          </p>
        </div>

        {/* ACTIVE */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Active
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {activeBills.length}
            </span>
          </div>

          {activeBills.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-xl">
                🔁
              </div>

              <p className="mt-4 font-semibold">
                No active recurring bills
              </p>

              <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
                Add rent, Wi-Fi, utilities or other regular costs.
              </p>

              <Link
                href={`/house/${id}/recurring/new`}
                className="mt-5 inline-flex rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10]"
              >
                Add first bill
              </Link>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {activeBills.map(
                (
                  bill,
                  index
                ) => {
                  const dueDate =
                    new Date(
                      `${bill.next_due_date}T00:00:00`
                    );

                  const difference =
                    dueDate.getTime() -
                    today.getTime();

                  const daysUntilDue =
                    Math.ceil(
                      difference /
                        (
                          1000 *
                          60 *
                          60 *
                          24
                        )
                    );

                  const overdue =
                    daysUntilDue < 0;

                  const dueSoon =
                    daysUntilDue >=
                      0 &&
                    daysUntilDue <= 7;

                  let dueLabel =
                    formatDate(
                      bill.next_due_date
                    );

                  if (overdue) {
                    const overdueDays =
                      Math.abs(
                        daysUntilDue
                      );

                    dueLabel =
                      `${overdueDays} day${
                        overdueDays === 1
                          ? ""
                          : "s"
                      } overdue`;
                  } else if (
                    daysUntilDue === 0
                  ) {
                    dueLabel =
                      "Due today";
                  } else if (
                    daysUntilDue === 1
                  ) {
                    dueLabel =
                      "Due tomorrow";
                  } else if (
                    dueSoon
                  ) {
                    dueLabel =
                      `Due in ${daysUntilDue} days`;
                  }

                  return (
                    <Link
                      key={bill.id}
                      href={`/house/${id}/recurring/${bill.id}`}
                      className={`flex items-center gap-3 px-4 py-4 transition hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      {/* ICON */}

                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-raised)] text-lg">
                        {categoryEmoji(
                          bill.category
                        )}
                      </div>

                      {/* INFO */}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {bill.title}
                          </p>

                          {overdue && (
                            <span className="rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--danger)]">
                              Overdue
                            </span>
                          )}

                          {!overdue &&
                            dueSoon && (
                              <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--warning)]">
                                Due soon
                              </span>
                            )}
                        </div>

                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {frequencyLabel(
                            bill.frequency
                          )}
                          {" · "}
                          Paid by{" "}
                          {memberMap.get(
                            bill.paid_by
                          ) ||
                            "Unknown"}
                        </p>

                        <p
                          className={`mt-1 text-xs ${
                            overdue
                              ? "text-[var(--danger)]"
                              : dueSoon
                              ? "text-[var(--warning)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {dueLabel}
                        </p>
                      </div>

                      {/* AMOUNT */}

                      <div className="shrink-0 text-right">
                        <p
                          className="text-sm font-semibold"
                          style={{
                            fontVariantNumeric:
                              "tabular-nums",
                          }}
                        >
                          {formatMoney(
                            Number(
                              bill.amount
                            ),
                            bill.currency ||
                              house.base_currency
                          )}
                        </p>

                        <p className="mt-1 text-[9px] capitalize text-[var(--text-muted)]">
                          {
                            bill.split_method
                          }
                        </p>
                      </div>

                      <span className="text-[var(--text-muted)]">
                        ›
                      </span>
                    </Link>
                  );
                }
              )}
            </div>
          )}
        </section>

        {/* PAUSED */}

        {pausedBills.length >
          0 && (
          <section className="mt-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Paused
              </h2>

              <span className="text-xs text-[var(--text-muted)]">
                {
                  pausedBills.length
                }
              </span>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {pausedBills.map(
                (
                  bill,
                  index
                ) => (
                  <Link
                    key={bill.id}
                    href={`/house/${id}/recurring/${bill.id}`}
                    className={`flex items-center gap-3 px-4 py-4 opacity-70 transition hover:bg-[var(--surface-hover)] ${
                      index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-raised)] text-lg grayscale">
                      {categoryEmoji(
                        bill.category
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {bill.title}
                        </p>

                        <span className="rounded-full bg-[var(--surface-raised)] px-2 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                          Paused
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {frequencyLabel(
                          bill.frequency
                        )}
                        {" · "}
                        Next{" "}
                        {formatDate(
                          bill.next_due_date
                        )}
                      </p>
                    </div>

                    <p className="shrink-0 text-sm font-semibold">
                      {formatMoney(
                        Number(
                          bill.amount
                        ),
                        bill.currency ||
                          house.base_currency
                      )}
                    </p>

                    <span className="text-[var(--text-muted)]">
                      ›
                    </span>
                  </Link>
                )
              )}
            </div>
          </section>
        )}

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}