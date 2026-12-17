import Link from "next/link";
import CurrencyBadge, {
  isForeignCurrency,
} from "./currency-badge";
import { formatMoney } from "@/lib/currency";
import { signAvatarUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { separateEmbeddedSplits } from "@/lib/expense-splits";
import { redirect } from "next/navigation";
import BottomNav from "./bottom-nav";
import {
  snoozeReminder,
} from "./reminder-actions";

import {
  computeDebts,
} from "@/lib/balances";
import SubmitButton from "@/components/submit-button";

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

function formatDate(date: string) {
  return new Intl.DateTimeFormat(
    "en-MY",
    {
      day: "numeric",
      month: "short",
    }
  ).format(
    new Date(`${date}T12:00:00`)
  );
}

function PlusIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

function PayIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

function CalendarIcon() {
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
      <rect
        x="3"
        y="5"
        width="18"
        height="16"
        rx="2"
      />
      <path d="M16 3v4" />
      <path d="M8 3v4" />
      <path d="M3 10h18" />
    </svg>
  );
}

function ChartIcon() {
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
      <path d="M4 19V9" />
      <path d="M10 19V5" />
      <path d="M16 19v-7" />
      <path d="M22 19V2" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="3"
      />

      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export default async function HousePage({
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
  // These queries only need the house id, so they
  // run alongside the auth check. RLS scopes each
  // one to the signed-in user, and the user check
  // below still redirects before anything renders.
  // Splits are embedded in the expenses query.

  const [
    {
      data: { user },
    },
    {
      data: house,
      error: houseError,
    },
    {
      data: membersData,
    },
    {
      data: expensesData,
    },
    {
      data: settlementsData,
    },
    {
      data: recurringBillsData,
    },
    {
      data: customCategoriesData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, base_currency, simplify_debts")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        "id, display_name, user_id, role, created_at"
      )
      .eq("house_id", id)
      .order("created_at"),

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
        notes,
        receipt_url,
        created_at,
        created_by,
        original_currency,
        expense_splits (
          expense_id,
          member_id,
          amount_owed
        )
        `
      )
      .eq("house_id", id)
      .order(
        "expense_date",
        {
          ascending: false,
        }
      )
      .order(
        "created_at",
        {
          ascending: false,
        }
      ),

    supabase
      .from("settlements")
      .select(
        `
        id,
        from_member,
        to_member,
        amount,
        settlement_date,
        notes,
        created_at,
        created_by,
        status
        `
      )
      .eq("house_id", id)
      .order(
        "settlement_date",
        {
          ascending: false,
        }
      )
      .order(
        "created_at",
        {
          ascending: false,
        }
      ),

    supabase
      .from("recurring_bills")
      .select(
        `
        id,
        title,
        category,
        amount,
        currency,
        next_due_date,
        is_active
        `
      )
      .eq("house_id", id)
      .eq("is_active", true)
      .order("next_due_date", {
        ascending: true,
      }),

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
  ]);

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE
  // =========================================

  if (
    houseError ||
    !house
  ) {
    return (
      <main className="min-h-screen bg-[var(--background)] px-5 py-10 text-[var(--text-primary)]">
        <div className="mx-auto max-w-md">
          <p>
            House not found.
          </p>
        </div>
      </main>
    );
  }

  const money = (amount: number) =>
    formatMoney(amount, house.base_currency);

  // =========================================
  // MEMBERS
  // =========================================

  const members =
    membersData ?? [];

  // =========================================
  // EXPENSES + SPLITS
  // =========================================

  const {
    expenses,
    splits,
  } =
    separateEmbeddedSplits(
      expensesData
    );

  // =========================================
  // SETTLEMENTS
  // =========================================

const settlements =
  settlementsData ?? [];

const confirmedSettlements =
  settlements.filter(
    (settlement) =>
      settlement.status ===
      "confirmed"
  );

  // =========================================
  // RECURRING BILLS
  // =========================================

  const recurringBills =
    recurringBillsData ?? [];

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
  // BALANCES
  // =========================================

  const { balances, debts } =
    computeDebts(
      members,
      expenses,
      splits,
      confirmedSettlements,
      Boolean(house.simplify_debts)
    );

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  const currentMember =
    members.find(
      (member) =>
        member.user_id ===
        user.id
    );

    const pendingConfirmations =
  currentMember
    ? settlements.filter(
        (settlement) =>
          settlement.status ===
            "pending" &&
          settlement.to_member ===
            currentMember.id
      )
    : [];

      // =========================================
  // MEMBER AVATARS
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

  // Avatar profiles need the member list and the
  // snoozes need the user id: one more parallel round.
  const [
    avatarProfiles,
    {
      data: snoozeRowsData,
    },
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
      .from(
        "reminder_snoozes"
      )
      .select(
        `
        reminder_key,
        snoozed_until
        `
      )
      .eq(
        "house_id",
        id
      )
      .eq(
        "user_id",
        user.id
      )
      .gt(
        "snoozed_until",
        new Date().toISOString()
      ),
  ]);

  const avatarPathByUserId =
    new Map(
      avatarProfiles.map(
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

  for (const member of members) {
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

  const currentBalance =
    currentMember
      ? balances[
          currentMember.id
        ] || 0
      : 0;

        // =========================================
  // REMINDERS
  // =========================================

  const malaysiaTodayParts =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "Asia/Kuala_Lumpur",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }
    ).formatToParts(
      new Date()
    );

  const reminderYear =
    malaysiaTodayParts.find(
      (part) =>
        part.type === "year"
    )?.value;

  const reminderMonth =
    malaysiaTodayParts.find(
      (part) =>
        part.type === "month"
    )?.value;

  const reminderDay =
    malaysiaTodayParts.find(
      (part) =>
        part.type === "day"
    )?.value;

  const todayDate =
    new Date(
      `${reminderYear}-${reminderMonth}-${reminderDay}T00:00:00`
    );

  // =========================================
  // ACTIVE SNOOZES (fetched with avatar profiles)
  // =========================================

  const snoozedKeys =
    new Set(
      (
        snoozeRowsData ?? []
      ).map(
        (row) =>
          row.reminder_key
      )
    );

  // =========================================
  // BILL REMINDERS
  // =========================================

  const dueBillReminders =
    recurringBills
      .map((bill) => {
        const dueDate =
          new Date(
            `${bill.next_due_date}T00:00:00`
          );

        const difference =
          dueDate.getTime() -
          todayDate.getTime();

        const daysUntilDue =
          Math.round(
            difference /
              (
                1000 *
                60 *
                60 *
                24
              )
          );

        return {
          ...bill,
          daysUntilDue,
        };
      })
      .filter(
        (bill) =>
          bill.daysUntilDue <= 7
      )
      .filter(
        (bill) =>
          !snoozedKeys.has(
            `bill:${bill.id}:${bill.next_due_date}`
          )
      );

  // =========================================
  // DEBT REMINDERS
  // =========================================

  const debtsYouOwe =
    currentMember
      ? debts.filter(
          (debt) =>
            debt.fromMemberId ===
              currentMember.id &&
            !snoozedKeys.has(
              `owe:${debt.fromMemberId}:${debt.toMemberId}`
            )
        )
      : [];

  const debtsOwedToYou =
    currentMember
      ? debts.filter(
          (debt) =>
            debt.toMemberId ===
              currentMember.id &&
            !snoozedKeys.has(
              `owed:${debt.fromMemberId}:${debt.toMemberId}`
            )
        )
      : [];

  // =========================================
  // REMINDER COUNT
  // =========================================

  const reminderCount =
    dueBillReminders.length +
    debtsYouOwe.length +
    debtsOwedToYou.length;

  // =========================================
  // THIS MONTH
  // =========================================

  const malaysiaDateParts =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "Asia/Kuala_Lumpur",
        year: "numeric",
        month: "2-digit",
      }
    ).formatToParts(
      new Date()
    );

  const currentYear =
    malaysiaDateParts.find(
      (part) =>
        part.type === "year"
    )?.value;

  const currentMonth =
    malaysiaDateParts.find(
      (part) =>
        part.type === "month"
    )?.value;

  const currentMonthKey =
    `${currentYear}-${currentMonth}`;

  const monthlyExpenses =
    expenses.filter(
      (expense) =>
        expense.expense_date.startsWith(
          currentMonthKey
        )
    );

  const monthlySpending =
    monthlyExpenses.reduce(
      (total, expense) =>
        total +
        Number(
          expense.amount
        ),
      0
    );

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-24">

        {/* HEADER */}

        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12px] font-medium tracking-[0.04em] text-[var(--text-muted)]">
              Hisab Lah
            </p>

            <h1 className="mt-1 truncate text-[28px] font-semibold tracking-[-0.035em]">
              {house.name}
            </h1>
          </div>

          <Link
            href={`/house/${id}/settings`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] active:scale-95"
            aria-label="House settings"
          >
            <SettingsIcon />
          </Link>
        </header>

        {/* BALANCE HERO */}

        <section className="relative mt-6 overflow-hidden rounded-[22px] border border-[var(--border)] bg-gradient-to-br from-[var(--surface-raised)] to-[var(--surface)] p-5">
          <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[var(--accent)] opacity-[0.10] blur-3xl" />

          <div className="relative">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              {currentBalance > 0
                ? "You are owed"
                : currentBalance < 0
                ? "You owe"
                : "Your balance"}
            </p>

            <p
              className={`mt-3 text-[36px] font-semibold leading-none tracking-[-0.045em] ${
                currentBalance > 0
                  ? "text-[var(--accent)]"
                  : currentBalance < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--text-primary)]"
              }`}
              style={{
                fontVariantNumeric:
                  "tabular-nums",
              }}
            >
              {money(
                currentBalance
              )}
            </p>

            <div className="mt-3 flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  currentBalance > 0
                    ? "bg-[var(--accent)]"
                    : currentBalance < 0
                    ? "bg-[var(--danger)]"
                    : "bg-[var(--text-muted)]"
                }`}
              />

              <p className="text-sm text-[var(--text-secondary)]">
                {currentBalance > 0
                  ? "Roommates owe you money"
                  : currentBalance < 0
                  ? "You have outstanding balances"
                  : "Everyone is settled"}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-4">
              <div>
                <p className="text-xs text-[var(--text-muted)]">
                  House spending this month
                </p>

                <p
                  className="mt-1 font-semibold"
                  style={{
                    fontVariantNumeric:
                      "tabular-nums",
                  }}
                >
                  {money(
                    monthlySpending
                  )}
                </p>
              </div>

              <Link
                href={`/house/${id}/insights`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-raised)] text-[var(--text-secondary)] transition active:scale-95"
                aria-label="View insights"
              >
                <ChartIcon />
              </Link>
            </div>
          </div>
        </section>

        {/* PRIMARY ACTIONS */}

        <section className="mt-4">
          <div className="grid grid-cols-[1.15fr_1fr] gap-3">
            <Link
              href={`/house/${id}/expenses/new`}
              className="flex min-h-[112px] flex-col justify-between rounded-[18px] bg-[var(--accent)] p-4 text-[#0b0d10] transition active:scale-[0.98]"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-black/10">
                <PlusIcon />
              </div>

              <div>
                <p className="font-semibold">
                  Add expense
                </p>

                <p className="mt-1 text-xs opacity-70">
                  Split a new cost
                </p>
              </div>
            </Link>

            <Link
              href={`/house/${id}/balances`}
              className="flex min-h-[112px] flex-col justify-between rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 transition active:scale-[0.98]"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-raised)] text-[var(--accent)]">
                <PayIcon />
              </div>

              <div>
                <p className="font-semibold">
                  Pay roommate
                </p>

                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Settle what you owe
                </p>
              </div>
            </Link>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link
              href={`/house/${id}/recurring`}
              className="flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 transition hover:bg-[var(--surface-hover)] active:scale-[0.98]"
            >
              <div className="flex items-center gap-3">
                <span className="text-[var(--warning)]">
                  <CalendarIcon />
                </span>

                <div>
                  <p className="text-sm font-medium">
                    Recurring
                  </p>

                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Bills & rent
                  </p>
                </div>
              </div>

              <span className="text-[var(--text-muted)]">
                ›
              </span>
            </Link>

            <Link
              href={`/house/${id}/insights`}
              className="flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 transition hover:bg-[var(--surface-hover)] active:scale-[0.98]"
            >
              <div className="flex items-center gap-3">
                <span className="text-[var(--accent)]">
                  <ChartIcon />
                </span>

                <div>
                  <p className="text-sm font-medium">
                    Insights
                  </p>

                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Spending stats
                  </p>
                </div>
              </div>

              <span className="text-[var(--text-muted)]">
                ›
              </span>
            </Link>
          </div>
        </section>

                {/* PENDING PAYMENT CONFIRMATIONS */}

        {pendingConfirmations.length >
          0 && (
          <section className="mt-6">
            <Link
              href={`/house/${id}/balances`}
              className="flex items-center gap-3 rounded-[18px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-4 transition active:scale-[0.99]"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[var(--surface-raised)] text-lg">
                💸
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {pendingConfirmations.length ===
                  1
                    ? "1 payment needs your confirmation"
                    : `${pendingConfirmations.length} payments need your confirmation`}
                </p>

                <p className="mt-1 text-xs text-[var(--warning)]">
                  Review payment
                  {pendingConfirmations.length ===
                  1
                    ? ""
                    : "s"}{" "}
                  and confirm what you received.
                </p>
              </div>

              <span className="text-lg text-[var(--warning)]">
                →
              </span>
            </Link>
          </section>
        )}

                        {/* REMINDERS */}

        {reminderCount > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Reminders
              </h2>

              <span className="rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--warning)]">
                {reminderCount}
              </span>
            </div>

            <div className="mt-3 space-y-2">

              {/* BILL REMINDERS */}

              {dueBillReminders.map(
                (bill) => {
                  const overdue =
                    bill.daysUntilDue < 0;

                  let dueText =
                    `Due in ${bill.daysUntilDue} days`;

                  if (overdue) {
                    const daysOverdue =
                      Math.abs(
                        bill.daysUntilDue
                      );

                    dueText =
                      `${daysOverdue} day${
                        daysOverdue === 1
                          ? ""
                          : "s"
                      } overdue`;
                  } else if (
                    bill.daysUntilDue ===
                    0
                  ) {
                    dueText =
                      "Due today";
                  } else if (
                    bill.daysUntilDue ===
                    1
                  ) {
                    dueText =
                      "Due tomorrow";
                  }

                  const reminderKey =
                    `bill:${bill.id}:${bill.next_due_date}`;

                  return (
                    <div
                      key={
                        reminderKey
                      }
                      className={`flex items-center rounded-[16px] border ${
                        overdue
                          ? "border-[var(--danger)]/25 bg-[var(--danger-soft)]"
                          : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
                      }`}
                    >
                      <Link
                        href={`/house/${id}/recurring/${bill.id}`}
                        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-lg">
                          {categoryEmoji(
                            bill.category
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {
                              bill.title
                            }
                          </p>

                          <p
                            className={`mt-1 text-xs ${
                              overdue
                                ? "text-[var(--danger)]"
                                : "text-[var(--warning)]"
                            }`}
                          >
                            {dueText}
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
                      </Link>

                      <form
  action={async () => {
    "use server";

    await snoozeReminder(
      id,
      reminderKey
    );
  }}
  className="shrink-0 pr-3"
>
  <SubmitButton
    className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
    pendingText="Hiding..."
  >
    Remind later
  </SubmitButton>
</form>
                    </div>
                  );
                }
              )}

              {/* YOU OWE */}

              {debtsYouOwe.map(
                (debt) => {
                  const toName =
                    memberMap.get(
                      debt.toMemberId
                    ) ||
                    "Roommate";

                  const reminderKey =
                    `owe:${debt.fromMemberId}:${debt.toMemberId}`;

                  return (
                    <div
                      key={
                        reminderKey
                      }
                      className="flex items-center rounded-[16px] border border-[var(--danger)]/20 bg-[var(--danger-soft)]"
                    >
                      <Link
                        href={`/house/${id}/balances`}
                        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5"
                      >
                        <Avatar
                          name={
                            toName
                          }
                          url={
                            avatarUrlByMemberId.get(
                              debt.toMemberId
                            ) || null
                          }
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            Pay{" "}
                            {toName}
                          </p>

                          <p className="mt-1 text-xs text-[var(--danger)]">
                            You still owe this roommate
                          </p>
                        </div>

                        <p className="shrink-0 text-sm font-semibold text-[var(--danger)]">
                          {money(
                            debt.amount
                          )}
                        </p>
                      </Link>

                      <form
  action={async () => {
    "use server";

    await snoozeReminder(
      id,
      reminderKey
    );
  }}
  className="shrink-0 pr-3"
>
  <SubmitButton
    className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
    pendingText="Hiding..."
  >
    Remind later
  </SubmitButton>
</form>
                    </div>
                  );
                }
              )}

              {/* OWED TO YOU */}

              {debtsOwedToYou.map(
                (debt) => {
                  const fromName =
                    memberMap.get(
                      debt.fromMemberId
                    ) ||
                    "Roommate";

                  const reminderKey =
                    `owed:${debt.fromMemberId}:${debt.toMemberId}`;

                  return (
                    <div
                      key={
                        reminderKey
                      }
                      className="flex items-center rounded-[16px] border border-[var(--accent)]/20 bg-[var(--accent-soft)]"
                    >
                      <Link
                        href={`/house/${id}/balances`}
                        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5"
                      >
                        <Avatar
                          name={
                            fromName
                          }
                          url={
                            avatarUrlByMemberId.get(
                              debt.fromMemberId
                            ) || null
                          }
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {
                              fromName
                            }{" "}
                            owes you
                          </p>

                          <p className="mt-1 text-xs text-[var(--accent)]">
                            Payment still outstanding
                          </p>
                        </div>

                        <p className="shrink-0 text-sm font-semibold text-[var(--accent)]">
                          {money(
                            debt.amount
                          )}
                        </p>
                      </Link>

                      <form
  action={async () => {
    "use server";

    await snoozeReminder(
      id,
      reminderKey
    );
  }}
  className="shrink-0 pr-3"
>
  <SubmitButton
    className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
    pendingText="Hiding..."
  >
    Remind later
  </SubmitButton>
</form>
                    </div>
                  );
                }
              )}
            </div>

            <p className="mt-2 px-1 text-[10px] text-[var(--text-muted)]">
              Remind later hides a reminder for 7 days.
            </p>
          </section>
        )}

        {/* WHO OWES WHO */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Who owes who
            </h2>

            <Link
              href={`/house/${id}/balances`}
              className="text-xs font-medium text-[var(--accent)]"
            >
              See all
            </Link>
          </div>

          {debts.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="font-medium">
                Everyone is settled 🎉
              </p>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                No outstanding balances right now.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {debts
                .slice(0, 4)
                .map(
                  (
                    debt,
                    index
                  ) => {
                    const fromName =
                      memberMap.get(
                        debt.fromMemberId
                      ) || "Unknown";

                    const toName =
                      memberMap.get(
                        debt.toMemberId
                      ) || "Unknown";

                    return (
                      <Link
                        key={`${debt.fromMemberId}-${debt.toMemberId}-${index}`}
                        href={`/house/${id}/balances`}
                        className={`flex items-center gap-3 px-4 py-3.5 transition hover:bg-[var(--surface-hover)] ${
                          index > 0
                            ? "border-t border-[var(--border)]"
                            : ""
                        }`}
                      >
                        <Avatar
  name={fromName}
  url={
    avatarUrlByMemberId.get(
      debt.fromMemberId
    ) || null
  }
/>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {fromName}
                          </p>

                          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                            owes{" "}
                            <span className="text-[var(--text-secondary)]">
                              {toName}
                            </span>
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className="text-sm font-semibold text-[var(--danger)]"
                            style={{
                              fontVariantNumeric:
                                "tabular-nums",
                            }}
                          >
                            {money(
                              debt.amount
                            )}
                          </p>

                          <p className="mt-0.5 text-[9px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                            Owes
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

        {/* MONTH SUMMARY */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              This month
            </h2>

            <Link
              href={`/house/${id}/insights`}
              className="text-xs font-medium text-[var(--accent)]"
            >
              Insights
            </Link>
          </div>

          <Link
            href={`/house/${id}/insights`}
            className="mt-3 block rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
          >
            <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
              <div className="pr-4">
                <p className="text-xs text-[var(--text-muted)]">
                  Total spent
                </p>

                <p
                  className="mt-1.5 text-lg font-semibold"
                  style={{
                    fontVariantNumeric:
                      "tabular-nums",
                  }}
                >
                  {money(
                    monthlySpending
                  )}
                </p>
              </div>

              <div className="pl-4">
                <p className="text-xs text-[var(--text-muted)]">
                  Expenses
                </p>

                <p className="mt-1.5 text-lg font-semibold">
                  {
                    monthlyExpenses.length
                  }
                </p>
              </div>
            </div>
          </Link>
        </section>

        {/* RECENT EXPENSES */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Recent expenses
            </h2>

            <Link
              href={`/house/${id}/expenses`}
              className="text-xs font-medium text-[var(--accent)]"
            >
              View all
            </Link>
          </div>

          {expenses.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-raised)]">
                🧾
              </div>

              <p className="mt-3 font-medium">
                No expenses yet
              </p>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Add your first shared expense to start tracking balances.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {expenses
                .slice(0, 4)
                .map(
                  (
                    expense,
                    index
                  ) => (
                    <Link
                      key={
                        expense.id
                      }
                      href={`/house/${id}/expenses/${expense.id}`}
                      className={`flex items-center gap-3 px-4 py-3.5 transition hover:bg-[var(--surface-hover)] ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--surface-raised)] text-base">
                        {categoryEmoji(
                          expense.category
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {
                              expense.title
                            }
                          </p>

                          {expense.receipt_url && (
                            <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                              Receipt
                            </span>
                          )}
                        </div>

                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {formatDate(
                            expense.expense_date
                          )}
                          {" · "}
                          Paid by{" "}
                          {memberMap.get(
                            expense.paid_by
                          ) ||
                            "Unknown"}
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
                              expense.amount
                            )
                          )}
                        {isForeignCurrency(
                          expense.original_currency,
                          house.base_currency
                        ) && (
                          <CurrencyBadge
                            code={
                              expense.original_currency
                            }
                          />
                        )}
                        </p>
                      </div>

                      <span className="text-[var(--text-muted)]">
                        ›
                      </span>
                    </Link>
                  )
                )}
            </div>
          )}
        </section>

        {/* RECENT PAYMENTS */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Recent payments
            </h2>

            <Link
              href={`/house/${id}/activity?filter=payments`}
              className="text-xs font-medium text-[var(--accent)]"
            >
              Activity
            </Link>
          </div>

          {settlements.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-raised)]">
                💸
              </div>

              <p className="mt-3 font-medium">
                No payments yet
              </p>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Repayments between roommates will appear here.
              </p>

              <Link
                href={`/house/${id}/settlements/new`}
                className="mt-4 inline-flex rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10]"
              >
                Record payment
              </Link>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {settlements
                .slice(0, 3)
                .map(
                  (
                    settlement,
                    index
                  ) => {
                    const fromName =
                      memberMap.get(
                        settlement.from_member
                      ) ||
                      "Unknown";

                    const toName =
                      memberMap.get(
                        settlement.to_member
                      ) ||
                      "Unknown";

                    return (
                      <Link
                        key={
                          settlement.id
                        }
                        href={`/house/${id}/settlements/${settlement.id}`}
                        className={`flex items-center gap-3 px-4 py-3.5 transition hover:bg-[var(--surface-hover)] ${
                          index > 0
                            ? "border-t border-[var(--border)]"
                            : ""
                        }`}
                      >
                        <div
  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
    settlement.status ===
    "confirmed"
      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
      : settlement.status ===
        "pending"
      ? "bg-[var(--warning-soft)] text-[var(--warning)]"
      : "bg-[var(--danger-soft)] text-[var(--danger)]"
  }`}
>
                          <PayIcon />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {fromName}
                            {" → "}
                            {toName}
                          </p>

                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            {formatDate(
                              settlement.settlement_date
                            )}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={`text-sm font-semibold ${
  settlement.status ===
  "confirmed"
    ? "text-[var(--accent)]"
    : settlement.status ===
      "pending"
    ? "text-[var(--warning)]"
    : "text-[var(--text-muted)]"
}`}
                            style={{
                              fontVariantNumeric:
                                "tabular-nums",
                            }}
                          >
                            {money(
                              Number(
                                settlement.amount
                              )
                            )}
                          </p>

                          <p
  className={`mt-0.5 text-[9px] font-semibold uppercase tracking-[0.07em] ${
    settlement.status ===
    "confirmed"
      ? "text-[var(--accent)]"
      : settlement.status ===
        "pending"
      ? "text-[var(--warning)]"
      : "text-[var(--danger)]"
  }`}
>
  {settlement.status ===
  "confirmed"
    ? "Confirmed"
    : settlement.status ===
      "pending"
    ? "Pending"
    : "Rejected"}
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

        {/* BALANCES SHORTCUT */}

        <Link
          href={`/house/${id}/balances`}
          className="mt-5 flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
        >
          <div>
            <p className="text-sm font-medium">
              All balances
            </p>

            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Full roommate breakdown
            </p>
          </div>

          <span className="text-lg text-[var(--accent)]">
            →
          </span>
        </Link>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}

function Avatar({
  name,
  url,
}: {
  name: string;
  url: string | null;
}) {
  return (
    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
      {url ? (
        <img
          src={url}
          alt={name}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[var(--text-secondary)]">
          {initials(name)}
        </div>
      )}
    </div>
  );
}