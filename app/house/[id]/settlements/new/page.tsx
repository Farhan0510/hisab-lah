import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import SettlementForm from "./settlement-form";
import BottomNav from "../../bottom-nav";

import {
  calculateBalances,
  simplifyDebts,
} from "@/lib/balances";

export default async function NewSettlementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    from?: string;
    to?: string;
    amount?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;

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
  // MEMBERS
  // =========================================

  const { data: membersData } =
    await supabase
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
      .order("created_at");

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
        expense_date,
        notes
        `
      )
      .eq("house_id", id);

  const expenses =
    expensesData ?? [];

  // =========================================
  // EXPENSE SPLITS
  // =========================================

  let splits: {
    expense_id: string;
    member_id: string;
    amount_owed: number | string;
  }[] = [];

  const expenseIds =
    expenses.map(
      (expense) => expense.id
    );

  if (expenseIds.length > 0) {
    const { data: splitData } =
      await supabase
        .from("expense_splits")
        .select(
          `
          expense_id,
          member_id,
          amount_owed
          `
        )
        .in(
          "expense_id",
          expenseIds
        );

    splits =
      splitData ?? [];
  }

  // =========================================
  // EXISTING PAYMENTS
  // =========================================

  const {
    data: settlementsData,
  } = await supabase
    .from("settlements")
    .select(
      `
      id,
      from_member,
      to_member,
      amount,
      settlement_date
      `
    )
    .eq("house_id", id);

  const settlements =
    settlementsData ?? [];

  // =========================================
  // CALCULATE CURRENT DEBTS
  // =========================================

  const balances =
    calculateBalances(
      members,
      expenses,
      splits,
      settlements
    );

  const debts =
    simplifyDebts(
      balances
    );

  const debtLimits: Record<
    string,
    number
  > = {};

  for (const debt of debts) {
    debtLimits[
      `${debt.fromMemberId}:${debt.toMemberId}`
    ] = debt.amount;
  }

  // =========================================
  // SAFE DEFAULT VALUES FROM URL
  // =========================================

  const validMemberIds =
    new Set(
      members.map(
        (member) =>
          member.id
      )
    );

  const defaultFromMember =
    query.from &&
    validMemberIds.has(
      query.from
    )
      ? query.from
      : undefined;

  const defaultToMember =
    query.to &&
    validMemberIds.has(
      query.to
    )
      ? query.to
      : undefined;

  const selectedDebt =
    defaultFromMember &&
    defaultToMember
      ? debtLimits[
          `${defaultFromMember}:${defaultToMember}`
        ]
      : undefined;

  const parsedAmount =
    Number(
      query.amount
    );

  let defaultAmount:
    | string
    | undefined;

  if (
    Number.isFinite(
      parsedAmount
    ) &&
    parsedAmount > 0
  ) {
    if (
      selectedDebt !==
        undefined &&
      selectedDebt > 0
    ) {
      defaultAmount =
        Math.min(
          parsedAmount,
          selectedDebt
        ).toFixed(2);
    }
  } else if (
    selectedDebt !==
      undefined &&
    selectedDebt > 0
  ) {
    defaultAmount =
      selectedDebt.toFixed(
        2
      );
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/balances`}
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
            Record payment
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Record money one roommate paid back to another.
          </p>
        </header>

        {/* INFO */}

        <div className="mt-5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            Payments reduce the current debt between two roommates.
            HouseSplit will prevent recording more than the amount currently owed.
          </p>
        </div>

        {/* FORM */}

        <SettlementForm
          houseId={id}
          members={members}
          defaultFromMember={
            defaultFromMember
          }
          defaultToMember={
            defaultToMember
          }
          defaultAmount={
            defaultAmount
          }
          debtLimits={
            debtLimits
          }
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}