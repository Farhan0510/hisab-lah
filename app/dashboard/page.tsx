import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { signAvatarUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { separateEmbeddedSplits } from "@/lib/expense-splits";
import CreateHouseForm from "./create-house-form";
import {
  calculateBalances,
} from "@/lib/balances";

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
  // PROFILE + ALL MEMBERSHIPS (parallel)
  // =========================================

  const [
    { data: profile },
    { data: membershipsData },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        `
        display_name,
        avatar_url
        `
      )
      .eq("id", user.id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        house_id,
        role,
        created_at
        `
      )
      .eq("user_id", user.id)
      .order("created_at", {
        ascending: true,
      }),
  ]);

  const displayName =
    profile?.display_name ||
    user.email ||
    "Hisab Lah user";

  const memberships =
    membershipsData ?? [];

  const houseIds =
    memberships.map(
      (membership) =>
        membership.house_id
    );

  const hasHouses =
    houseIds.length > 0;

  // =========================================
  // AVATAR, HOUSES, MEMBERS, EXPENSES (+ SPLITS),
  // CONFIRMED SETTLEMENTS (parallel)
  // =========================================

  const [
    avatarUrl,
    houses,
    allHouseMembers,
    expenseRows,
    allSettlements,
  ] = await Promise.all([
    profile?.avatar_url
      ? signAvatarUrls(
          supabase,
          user.id,
          [profile.avatar_url]
        ).then(
          (urls) =>
            urls.get(
              profile.avatar_url
            ) ?? null
        )
      : Promise.resolve(null),

    hasHouses
      ? supabase
          .from("houses")
          .select(
            `
            id,
            name,
            created_by,
            created_at,
            base_currency
            `
          )
          .in("id", houseIds)
          .then(
            ({ data }) =>
              (data ?? []) as {
                id: string;
                name: string;
                created_by: string;
                created_at: string;
                base_currency: string;
              }[]
          )
      : Promise.resolve([]),

    hasHouses
      ? supabase
          .from("house_members")
          .select(
            `
            id,
            house_id,
            display_name,
            user_id,
            role,
            created_at
            `
          )
          .in(
            "house_id",
            houseIds
          )
          .then(
            ({ data }) =>
              (data ?? []) as {
                id: string;
                house_id: string;
                display_name: string;
                user_id: string | null;
                role: string;
                created_at: string;
              }[]
          )
      : Promise.resolve([]),

    hasHouses
      ? supabase
          .from("expenses")
          .select(
            `
            id,
            house_id,
            title,
            category,
            amount,
            paid_by,
            expense_date,
            notes,
            expense_splits (
              expense_id,
              member_id,
              amount_owed
            )
            `
          )
          .in(
            "house_id",
            houseIds
          )
          .then(
            ({ data }) =>
              (data ?? []) as {
                id: string;
                house_id: string;
                title: string;
                category: string;
                amount: number | string;
                paid_by: string;
                expense_date: string;
                notes: string | null;
                expense_splits: {
                  expense_id: string;
                  member_id: string;
                  amount_owed: number | string;
                }[];
              }[]
          )
      : Promise.resolve([]),

    hasHouses
      ? supabase
          .from("settlements")
          .select(
            `
            id,
            house_id,
            from_member,
            to_member,
            amount,
            settlement_date,
            status
            `
          )
          .in(
            "house_id",
            houseIds
          )
          .eq(
            "status",
            "confirmed"
          )
          .then(
            ({ data }) =>
              (data ?? []) as {
                id: string;
                house_id: string;
                from_member: string;
                to_member: string;
                amount: number | string;
                settlement_date: string;
                status: string;
              }[]
          )
      : Promise.resolve([]),
  ]);

  const houseMap =
    new Map(
      houses.map(
        (house) => [
          house.id,
          house,
        ]
      )
    );

  const memberCountByHouse =
    new Map<string, number>();

  for (const member of allHouseMembers) {
    memberCountByHouse.set(
      member.house_id,
      (memberCountByHouse.get(
        member.house_id
      ) || 0) + 1
    );
  }

  const {
    expenses: allExpenses,
    splits: allSplits,
  } =
    separateEmbeddedSplits(
      expenseRows
    );

  // =========================================
  // BALANCE FOR EACH HOUSE
  // =========================================

  const balanceByHouse =
    new Map<string, number>();

  for (const membership of memberships) {
    const houseMembers =
      allHouseMembers.filter(
        (member) =>
          member.house_id ===
          membership.house_id
      );

    const houseExpenses =
      allExpenses.filter(
        (expense) =>
          expense.house_id ===
          membership.house_id
      );

    const houseExpenseIds =
      new Set(
        houseExpenses.map(
          (expense) =>
            expense.id
        )
      );

    const houseSplits =
      allSplits.filter(
        (split) =>
          houseExpenseIds.has(
            split.expense_id
          )
      );

    const houseSettlements =
      allSettlements.filter(
        (settlement) =>
          settlement.house_id ===
          membership.house_id
      );

    const balances =
      calculateBalances(
        houseMembers,
        houseExpenses,
        houseSplits,
        houseSettlements
      );

    balanceByHouse.set(
      membership.house_id,
      balances[
        membership.id
      ] || 0
    );
  }
  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-12">

        {/* BRAND */}

        <div className="flex items-center justify-between">
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
              H
            </div>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Hisab Lah
            </p>
          </div>

          <Link
            href="/settings"
            className="text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
          >
            Account
          </Link>
        </div>

        {/* USER */}

        <header className="mt-8">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[var(--text-secondary)]">
                  {initials(
                    displayName
                  )}
                </div>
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

        {/* YOUR HOUSES */}

        {memberships.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                  Your spaces
                </p>

                <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.025em]">
                  Houses
                </h2>
              </div>

              <span className="text-xs text-[var(--text-muted)]">
                {memberships.length}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {memberships.map(
                (membership) => {
                  const house =
                    houseMap.get(
                      membership.house_id
                    );

                  if (!house) {
                    return null;
                  }

                  const memberCount =
                    memberCountByHouse.get(
                      house.id
                    ) || 0;

                    const balance =
  balanceByHouse.get(
    house.id
  ) || 0;

                  return (
                    <Link
                      key={
                        membership.id
                      }
                      href={`/house/${house.id}`}
                      className="flex items-center gap-4 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-base font-semibold text-[var(--accent)]">
                        {initials(
                          house.name
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {house.name}
                          </p>

                          {membership.role ===
                            "owner" && (
                            <span className="rounded-full bg-[var(--surface-raised)] px-2 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                              Owner
                            </span>
                          )}
                        </div>

                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {memberCount}{" "}
                          {memberCount ===
                          1
                            ? "member"
                            : "members"}
                        </p>
                        <p
  className={`mt-1 text-xs font-medium ${
    balance > 0
      ? "text-[var(--accent)]"
      : balance < 0
      ? "text-[var(--danger)]"
      : "text-[var(--text-muted)]"
  }`}
  style={{
    fontVariantNumeric:
      "tabular-nums",
  }}
>
  {balance > 0
    ? `You are owed ${formatMoney(
        balance,
        house.base_currency,
        { absolute: true }
      )}`
    : balance < 0
    ? `You owe ${formatMoney(
        balance,
        house.base_currency,
        { absolute: true }
      )}`
    : "Settled up"}
</p>
                      </div>

                      <span className="text-lg text-[var(--text-muted)]">
                        ›
                      </span>
                    </Link>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* CREATE HOUSE */}

        <section className="mt-8 rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            {memberships.length > 0
              ? "New space"
              : "Get started"}
          </p>

          <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.025em]">
            {memberships.length > 0
              ? "Create another house"
              : "Create your house"}
          </h2>

          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            {memberships.length > 0
              ? "Keep expenses separate for another home, flat or group."
              : "Create one shared space for rent, utilities, groceries and other household expenses."}
          </p>

          <div className="mt-5">
            <CreateHouseForm />
          </div>
        </section>

        {/* JOIN */}

        <section className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-semibold">
            Joining another house?
          </p>

          <p className="mt-1.5 text-xs leading-5 text-[var(--text-muted)]">
            Open the invite link sent by the house owner. You can belong to multiple houses using the same account.
          </p>
        </section>
      </div>
    </main>
  );
}