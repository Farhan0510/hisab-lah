import Link from "next/link";
import { separateEmbeddedSplits } from "@/lib/expense-splits";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import SettlementForm from "./settlement-form";
import BottomNav from "../../bottom-nav";

import {
  computeDebts,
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
  // DATA (one round trip)
  // =========================================
  //
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user. Splits are embedded.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { data: expensesData },
    {
      data: settlementsData,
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
        `
        id,
        display_name,
        user_id,
        role,
        created_at
        `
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
        expense_splits (
          expense_id,
          member_id,
          amount_owed
        )
        `
      )
      .eq("house_id", id),

    supabase
      .from("settlements")
      .select(
        `
        id,
        from_member,
        to_member,
        amount,
        settlement_date,
        status
        `
      )
      .eq("house_id", id),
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
  // EXISTING PAYMENTS
  // =========================================

  const settlements =
    settlementsData ?? [];

  // =========================================
  // CALCULATE CURRENT DEBTS
  // =========================================

  // Only confirmed payments reduce debts. Pending ones
  // are subtracted per pair below, so they cap the
  // payable amount without shifting other pairs.
  const { debts } =
    computeDebts(
      members,
      expenses,
      splits,
      settlements.filter(
        (settlement) =>
          settlement.status ===
          "confirmed"
      ),
      Boolean(house.simplify_debts)
    );

  const debtLimits: Record<
    string,
    number
  > = {};

  for (const debt of debts) {
    const pendingCents =
      settlements
        .filter(
          (settlement) =>
            settlement.status ===
              "pending" &&
            settlement.from_member ===
              debt.fromMemberId &&
            settlement.to_member ===
              debt.toMemberId
        )
        .reduce(
          (total, settlement) =>
            total +
            Math.round(
              Number(
                settlement.amount
              ) * 100
            ),
          0
        );

    const remaining =
      Math.max(
        0,
        Math.round(debt.amount * 100) -
          pendingCents
      ) / 100;

    if (remaining > 0) {
      debtLimits[
        `${debt.fromMemberId}:${debt.toMemberId}`
      ] = remaining;
    }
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
            Hisab Lah will prevent recording more than the amount currently owed.
          </p>
        </div>

        {/* FORM */}

        <SettlementForm
          currency={house.base_currency}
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