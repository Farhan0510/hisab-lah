import Link from "next/link";
import {
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import { separateEmbeddedSplits } from "@/lib/expense-splits";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";


function builtInCategoryLabel(category: string) {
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

  return labels[category] || null;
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
      month - 1 + difference,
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

function monthKey(
  year: number,
  month: number
) {
  return `${year}-${String(
    month
  ).padStart(2, "0")}`;
}

function percentageChange(
  current: number,
  previous: number
) {
  if (previous === 0) {
    return current > 0
      ? null
      : 0;
  }

  return (
    ((current - previous) /
      previous) *
    100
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

  const previousStartDate =
    `${previous.year}-${String(
      previous.month
    ).padStart(2, "0")}-01`;

  const trendStart =
    changeMonth(
      year,
      month,
      -5
    );

  const trendStartDate =
    `${trendStart.year}-${String(
      trendStart.month
    ).padStart(2, "0")}-01`;

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // All queries need only the house id and month, so
  // they run alongside the auth check; RLS scopes each
  // one to the signed-in user. Current-month splits are
  // embedded in the current-month expenses query.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    {
      data: customCategoriesData,
    },
    { data: expensesData },
    {
      data: previousExpensesData,
    },
    {
      data: trendExpensesData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, base_currency")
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
      .eq("house_id", id),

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
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        expense_date,
        expense_splits (
          expense_id,
          member_id,
          amount_owed
        )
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
      }),

    supabase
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
        previousStartDate
      )
      .lt(
        "expense_date",
        startDate
      ),

    supabase
      .from("expenses")
      .select(
        `
        id,
        amount,
        expense_date
        `
      )
      .eq("house_id", id)
      .gte(
        "expense_date",
        trendStartDate
      )
      .lt(
        "expense_date",
        nextStartDate
      ),
  ]);

  // =========================================
  // USER
  // =========================================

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
  // MEMBERS + MEMBERSHIP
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

  const customCategoryMap =
    new Map(
      customCategories.map(
        (category) => [
          category.name
            .trim()
            .toLowerCase(),
          {
            name:
              category.name,
            emoji:
              category.emoji,
          },
        ]
      )
    );

  function categoryDisplay(
    category: string
  ) {
    const builtIn =
      builtInCategoryLabel(
        category
      );

    if (builtIn) {
      return builtIn;
    }

    const custom =
      customCategoryMap.get(
        category
          .trim()
          .toLowerCase()
      );

    if (custom) {
      return `${custom.emoji} ${custom.name}`;
    }

    return category
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map(
        (word: string) =>
          word
            .charAt(0)
            .toUpperCase() +
          word.slice(1)
      )
      .join(" ");
  }

  // =========================================
  // CURRENT MONTH EXPENSES + SPLITS
  // =========================================

  const {
    expenses,
    splits: currentSplits,
  } =
    separateEmbeddedSplits(
      expensesData
    );

  // =========================================
  // PREVIOUS MONTH EXPENSES
  // =========================================

  const previousExpenses =
    previousExpensesData ?? [];

  // =========================================
  // SIX MONTH TREND
  // =========================================

  const trendExpenses =
    trendExpensesData ?? [];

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

  const previousTotal =
    previousExpenses.reduce(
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

  const monthChange =
    percentageChange(
      totalSpent,
      previousTotal
    );

  const average =
    expenses.length > 0
      ? totalSpent /
        expenses.length
      : 0;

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

  // =========================================
  // CATEGORY TOTALS
  // =========================================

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

    const categoryKey =
  expense.category
    .trim()
    .toLowerCase();

categoryTotals[
  categoryKey
] =
  (categoryTotals[
    categoryKey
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

  // =========================================
  // PERSONAL SPENDING
  // =========================================

  const yourPaid =
    expenses
      .filter(
        (expense) =>
          expense.paid_by ===
          currentMember.id
      )
      .reduce(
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

  const yourShare =
    currentSplits
      .filter(
        (split) =>
          split.member_id ===
          currentMember.id
      )
      .reduce(
        (
          sum,
          split
        ) =>
          sum +
          Number(
            split.amount_owed
          ),
        0
      );

  const personalDifference =
    yourPaid -
    yourShare;

  // =========================================
  // TOP PAYER
  // =========================================

  const topPayer =
    sortedPayers.length > 0
      ? sortedPayers[0]
      : null;

  // =========================================
  // SIX MONTH TREND DATA
  // =========================================

  const monthlyTrend: {
    year: number;
    month: number;
    label: string;
    total: number;
  }[] = [];

  for (
    let offset = -5;
    offset <= 0;
    offset++
  ) {
    const point =
      changeMonth(
        year,
        month,
        offset
      );

    const key =
      monthKey(
        point.year,
        point.month
      );

    const total =
      trendExpenses
        .filter(
          (expense) =>
            expense.expense_date.slice(
              0,
              7
            ) === key
        )
        .reduce(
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

    monthlyTrend.push({
      year: point.year,
      month: point.month,
      label:
        new Intl.DateTimeFormat(
          "en-MY",
          {
            month: "short",
          }
        ).format(
          new Date(
            Date.UTC(
              point.year,
              point.month - 1,
              1
            )
          )
        ),
      total,
    });
  }

  const highestTrendTotal =
    Math.max(
      ...monthlyTrend.map(
        (item) =>
          item.total
      ),
      1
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

          <div className="mt-3">
            {monthChange === null ? (
              <p className="text-xs text-[var(--text-muted)]">
                No spending in the previous month
              </p>
            ) : monthChange === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Same spending as last month
              </p>
            ) : (
              <p
                className={`text-xs font-medium ${
                  monthChange > 0
                    ? "text-[var(--warning)]"
                    : "text-[var(--accent)]"
                }`}
              >
                {monthChange > 0
                  ? "↑"
                  : "↓"}{" "}
                {Math.abs(
                  monthChange
                ).toFixed(1)}
                % vs last month
              </p>
            )}
          </div>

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

        {/* SIX MONTH TREND */}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Spending trend
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              Last 6 months
            </span>
          </div>

          <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex h-36 items-end gap-2">
              {monthlyTrend.map(
                (item) => {
                  const height =
                    item.total > 0
                      ? Math.max(
                          (item.total /
                            highestTrendTotal) *
                            100,
                          6
                        )
                      : 2;

                  const isSelected =
                    item.year ===
                      year &&
                    item.month ===
                      month;

                  return (
                    <div
                      key={`${item.year}-${item.month}`}
                      className="flex min-w-0 flex-1 flex-col items-center justify-end"
                    >
                      <p
                        className={`mb-2 text-[9px] font-medium ${
                          isSelected
                            ? "text-[var(--text-primary)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {item.total > 0
                          ? `${currencySymbol(
                              house.base_currency
                            )}${Math.round(
                              item.total
                            )}`
                          : "—"}
                      </p>

                      <div className="flex h-24 w-full items-end justify-center">
                        <div
                          className={`w-full max-w-[28px] rounded-t-[6px] ${
                            isSelected
                              ? "bg-[var(--accent)]"
                              : "bg-[var(--surface-raised)]"
                          }`}
                          style={{
                            height: `${height}%`,
                          }}
                        />
                      </div>

                      <p
                        className={`mt-2 text-[10px] ${
                          isSelected
                            ? "font-semibold text-[var(--accent)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {item.label}
                      </p>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </section>

        {/* YOUR MONTH */}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Your month
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              Your activity
            </span>
          </div>

          <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
              <div className="p-4">
                <p className="text-xs text-[var(--text-muted)]">
                  You paid
                </p>

                <p
                  className="mt-1.5 text-lg font-semibold"
                  style={{
                    fontVariantNumeric:
                      "tabular-nums",
                  }}
                >
                  {money(yourPaid)}
                </p>
              </div>

              <div className="p-4">
                <p className="text-xs text-[var(--text-muted)]">
                  Your share
                </p>

                <p
                  className="mt-1.5 text-lg font-semibold"
                  style={{
                    fontVariantNumeric:
                      "tabular-nums",
                  }}
                >
                  {money(yourShare)}
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--border)] px-4 py-4">
              {Math.abs(
                personalDifference
              ) < 0.01 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  You paid almost exactly your share this month.
                </p>
              ) : personalDifference >
                0 ? (
                <>
                  <p className="text-sm font-medium text-[var(--accent)]">
                    You fronted{" "}
                    {money(
                      personalDifference
                    )}{" "}
                    more than your share
                  </p>

                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Part of this may be owed back to you through house balances.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-[var(--warning)]">
                    Others fronted{" "}
                    {money(
                      Math.abs(
                        personalDifference
                      )
                    )}{" "}
                    of your share
                  </p>

                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Your final repayment depends on the house&apos;s combined balances.
                  </p>
                </>
              )}
            </div>
          </div>
        </section>

        {/* EMPTY STATE OR MONTH DETAILS */}

        {expenses.length === 0 ? (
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
                    {categoryDisplay(
                      biggestExpense.category
                    ).split(" ")[0]}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {biggestExpense.title}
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

            {/* TOP PAYER */}

            {topPayer && (
              <section className="mt-7">
                <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                  Top payer
                </p>

                <div className="mt-3 flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-sm">
                    👑
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {memberMap.get(
                        topPayer[0]
                      ) || "Unknown"}
                    </p>

                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Paid the most this month
                    </p>
                  </div>

                  <p
                    className="shrink-0 text-sm font-semibold text-[var(--accent)]"
                    style={{
                      fontVariantNumeric:
                        "tabular-nums",
                    }}
                  >
                    {money(
                      topPayer[1]
                    )}
                  </p>
                </div>
              </section>
            )}

            {/* CATEGORIES */}

            <section className="mt-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                  By category
                </h2>

                <span className="text-xs text-[var(--text-muted)]">
                  {sortedCategories.length}{" "}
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
                            {categoryDisplay(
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
                  {sortedPayers.length}{" "}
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