import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";

function money(amount: number) {
  return `RM ${Number(amount).toFixed(2)}`;
}

function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    rent: "🏠 Rent",
    electricity: "⚡ Electricity",
    water: "💧 Water",
    wifi: "📶 Wi-Fi",
    food: "🍔 Food",
    groceries: "🛒 Groceries",
    transport: "🚗 Transport",
    household: "🧹 Household",
    other: "📦 Other",
  };

  return labels[category] || "📦 Other";
}

function monthName(
  year: number,
  month: number
) {
  return new Intl.DateTimeFormat(
    "en-MY",
    {
      month: "long",
      year: "numeric",
    }
  ).format(
    new Date(
      Date.UTC(
        year,
        month - 1,
        1
      )
    )
  );
}

function changeMonth(
  year: number,
  month: number,
  difference: number
) {
  const date = new Date(
    Date.UTC(
      year,
      month -
        1 +
        difference,
      1
    )
  );

  return {
    year: date.getUTCFullYear(),
    month:
      date.getUTCMonth() + 1,
  };
}

function initials(
  name: string
) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (part: string) =>
        part[0]
    )
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDate(
  date: string
) {
  return new Intl.DateTimeFormat(
    "en-MY",
    {
      day: "numeric",
      month: "short",
    }
  ).format(
    new Date(
      `${date}T12:00:00`
    )
  );
}

export default async function InsightsPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    year?: string;
    month?: string;
  }>;
}) {
  const { id } = await params;

  const query =
    await searchParams;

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
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, name")
      .eq("id", id)
      .single();

  if (!house) {
    redirect("/dashboard");
  }

  // =========================================
  // MEMBERSHIP
  // =========================================

  const {
    data: currentMember,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // MONTH
  // =========================================

  const now = new Date();

  let year =
    Number(query.year) ||
    now.getFullYear();

  let month =
    Number(query.month) ||
    now.getMonth() + 1;

  if (
    !Number.isInteger(year) ||
    year < 2000 ||
    year > 2100 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    year = now.getFullYear();
    month =
      now.getMonth() + 1;
  }

  const startDate =
    `${year}-${String(
      month
    ).padStart(2, "0")}-01`;

  const next =
    changeMonth(
      year,
      month,
      1
    );

  const nextStartDate =
    `${next.year}-${String(
      next.month
    ).padStart(2, "0")}-01`;

  const previous =
    changeMonth(
      year,
      month,
      -1
    );

  // =========================================
  // MEMBERS
  // =========================================

  const { data: membersData } =
    await supabase
      .from("house_members")
      .select(
        "id, display_name"
      )
      .eq("house_id", id);

  const members =
    membersData ?? [];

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
  // EXPENSES
  // =========================================

  const { data: expensesData } =
    await supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        expense_date
        `
      )
      .eq("house_id", id)
      .gte(
        "expense_date",
        startDate
      )
      .lt(
        "expense_date",
        nextStartDate
      )
      .order("expense_date", {
        ascending: false,
      });

  const expenses =
    expensesData ?? [];

  // =========================================
  // ANALYTICS
  // =========================================

  const totalSpent =
    expenses.reduce(
      (
        sum,
        expense
      ) =>
        sum +
        Number(
          expense.amount
        ),
      0
    );

  const biggestExpense =
    expenses.length > 0
      ? expenses.reduce(
          (
            biggest,
            expense
          ) =>
            Number(
              expense.amount
            ) >
            Number(
              biggest.amount
            )
              ? expense
              : biggest
        )
      : null;

  const categoryTotals:
    Record<
      string,
      number
    > = {};

  const payerTotals:
    Record<
      string,
      number
    > = {};

  for (const expense of expenses) {
    const amount =
      Number(
        expense.amount
      );

    categoryTotals[
      expense.category
    ] =
      (categoryTotals[
        expense.category
      ] || 0) +
      amount;

    payerTotals[
      expense.paid_by
    ] =
      (payerTotals[
        expense.paid_by
      ] || 0) +
      amount;
  }

  const sortedCategories =
    Object.entries(
      categoryTotals
    ).sort(
      (a, b) =>
        b[1] - a[1]
    );

  const sortedPayers =
    Object.entries(
      payerTotals
    ).sort(
      (a, b) =>
        b[1] - a[1]
    );

  const average =
    expenses.length > 0
      ? totalSpent /
        expenses.length
      : 0;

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
            Spending insights
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            See where the house spent money this month.
          </p>
        </header>

        {/* MONTH PICKER */}

        <div className="mt-6 flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-2">
          <Link
            href={`/house/${id}/insights?year=${previous.year}&month=${previous.month}`}
            className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
            aria-label="Previous month"
          >
            ←
          </Link>

          <p className="text-sm font-semibold">
            {monthName(
              year,
              month
            )}
          </p>

          <Link
            href={`/house/${id}/insights?year=${next.year}&month=${next.month}`}
            className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
            aria-label="Next month"
          >
            →
          </Link>
        </div>

        {/* SUMMARY */}

        <section className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Total spending
          </p>

          <p
            className="mt-1 text-[32px] font-semibold tracking-[-0.04em]"
            style={{
              fontVariantNumeric:
                "tabular-nums",
            }}
          >
            {money(totalSpent)}
          </p>

          <div className="mt-5 grid grid-cols-2 divide-x divide-[var(--border)] border-t border-[var(--border)] pt-4">
            <div className="pr-4">
              <p className="text-xs text-[var(--text-muted)]">
                Expenses
              </p>

              <p className="mt-1 text-sm font-semibold">
                {expenses.length}
              </p>
            </div>

            <div className="pl-4">
              <p className="text-xs text-[var(--text-muted)]">
                Average
              </p>

              <p
                className="mt-1 text-sm font-semibold"
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                {money(average)}
              </p>
            </div>
          </div>
        </section>

        {expenses.length ===
        0 ? (
          <div className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-xl">
              📊
            </div>

            <p className="mt-4 font-semibold">
              No spending this month
            </p>

            <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
              Expenses recorded for this month will appear here.
            </p>
          </div>
        ) : (
          <>
            {/* BIGGEST */}

            {biggestExpense && (
              <section className="mt-7">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                    Biggest expense
                  </h2>

                  <span className="text-xs text-[var(--text-muted)]">
                    This month
                  </span>
                </div>

                <Link
                  href={`/house/${id}/expenses/${biggestExpense.id}`}
                  className="flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)]"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-raised)] text-lg">
                    {categoryLabel(
                      biggestExpense.category
                    ).split(" ")[0]}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {
                        biggestExpense.title
                      }
                    </p>

                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {formatDate(
                        biggestExpense.expense_date
                      )}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className="text-sm font-semibold"
                      style={{
                        fontVariantNumeric:
                          "tabular-nums",
                      }}
                    >
                      {money(
                        Number(
                          biggestExpense.amount
                        )
                      )}
                    </p>

                    <span className="text-[var(--text-muted)]">
                      ›
                    </span>
                  </div>
                </Link>
              </section>
            )}

            {/* CATEGORIES */}

            <section className="mt-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                  By category
                </h2>

                <span className="text-xs text-[var(--text-muted)]">
                  {
                    sortedCategories.length
                  }{" "}
                  {sortedCategories.length ===
                  1
                    ? "category"
                    : "categories"}
                </span>
              </div>

              <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
                {sortedCategories.map(
                  (
                    [
                      category,
                      amount,
                    ],
                    index
                  ) => {
                    const percentage =
                      totalSpent >
                      0
                        ? (amount /
                            totalSpent) *
                          100
                        : 0;

                    return (
                      <div
                        key={
                          category
                        }
                        className={`px-4 py-4 ${
                          index > 0
                            ? "border-t border-[var(--border)]"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4">
                          <p className="text-sm font-medium">
                            {categoryLabel(
                              category
                            )}
                          </p>

                          <p
                            className="text-sm font-semibold"
                            style={{
                              fontVariantNumeric:
                                "tabular-nums",
                            }}
                          >
                            {money(
                              amount
                            )}
                          </p>
                        </div>

                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-raised)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{
                              width: `${Math.max(
                                percentage,
                                2
                              )}%`,
                            }}
                          />
                        </div>

                        <p className="mt-2 text-xs text-[var(--text-muted)]">
                          {percentage.toFixed(
                            1
                          )}
                          % of spending
                        </p>
                      </div>
                    );
                  }
                )}
              </div>
            </section>

            {/* PAYERS */}

            <section className="mt-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                  Who paid
                </h2>

                <span className="text-xs text-[var(--text-muted)]">
                  {
                    sortedPayers.length
                  }{" "}
                  {sortedPayers.length ===
                  1
                    ? "payer"
                    : "payers"}
                </span>
              </div>

              <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
                {sortedPayers.map(
                  (
                    [
                      memberId,
                      amount,
                    ],
                    index
                  ) => {
                    const name =
                      memberMap.get(
                        memberId
                      ) ||
                      "Unknown";

                    return (
                      <div
                        key={
                          memberId
                        }
                        className={`flex items-center gap-3 px-4 py-4 ${
                          index > 0
                            ? "border-t border-[var(--border)]"
                            : ""
                        }`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
                          {initials(
                            name
                          )}
                        </div>

                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {name}
                        </span>

                        <span
                          className="shrink-0 text-sm font-semibold"
                          style={{
                            fontVariantNumeric:
                              "tabular-nums",
                          }}
                        >
                          {money(
                            amount
                          )}
                        </span>
                      </div>
                    );
                  }
                )}
              </div>
            </section>
          </>
        )}

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}