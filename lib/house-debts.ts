import type { SupabaseClient } from "@supabase/supabase-js";

import {
  computeDebts,
  type Debt,
  type Expense,
  type ExpenseSplit,
  type Settlement,
} from "@/lib/balances";
import { separateEmbeddedSplits } from "@/lib/expense-splits";

type SettlementRow = Settlement & {
  status: string;
};

/*
 * Current debts of a house, honouring houses.simplify_debts.
 * Only confirmed payments reduce debts; pending ones are
 * returned separately so callers can cap what is still payable.
 * Returns null when any query fails.
 */
export async function loadHouseDebts(
  supabase: SupabaseClient,
  houseId: string
) {
  const [
    { data: house, error: houseError },
    { data: members, error: membersError },
    { data: expenseRows, error: expensesError },
    { data: settlementRows, error: settlementsError },
  ] = await Promise.all([
    supabase
      .from("houses")
      .select("simplify_debts")
      .eq("id", houseId)
      .single(),

    supabase
      .from("house_members")
      .select("id, display_name")
      .eq("house_id", houseId),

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
      .eq("house_id", houseId),

    supabase
      .from("settlements")
      .select(
        "id, from_member, to_member, amount, settlement_date, status"
      )
      .eq("house_id", houseId),
  ]);

  if (
    houseError ||
    membersError ||
    expensesError ||
    settlementsError ||
    !house
  ) {
    return null;
  }

  const { expenses, splits } =
    separateEmbeddedSplits<
      ExpenseSplit,
      Expense & {
        expense_splits?: unknown;
      }
    >(
      (expenseRows ??
        []) as (Expense & {
        expense_splits?: unknown;
      })[]
    );

  const settlements =
    (settlementRows ??
      []) as SettlementRow[];

  const simplify = Boolean(
    house.simplify_debts
  );

  const { balances, debts } =
    computeDebts(
      members ?? [],
      expenses,
      splits,
      settlements.filter(
        (settlement) =>
          settlement.status ===
          "confirmed"
      ),
      simplify
    );

  function pendingAmount(
    from: string,
    to: string
  ) {
    return (
      Math.round(
        settlements
          .filter(
            (settlement) =>
              settlement.status ===
                "pending" &&
              settlement.from_member ===
                from &&
              settlement.to_member ===
                to
          )
          .reduce(
            (total, settlement) =>
              total +
              Number(
                settlement.amount
              ) *
                100,
            0
          )
      ) / 100
    );
  }

  // What `from` can still pay `to`: the debt
  // minus payments waiting for confirmation.
  function remainingDebt(
    from: string,
    to: string
  ): number {
    const debt =
      debts.find(
        (item: Debt) =>
          item.fromMemberId ===
            from &&
          item.toMemberId === to
      )?.amount ?? 0;

    return Math.max(
      0,
      Math.round(
        (debt -
          pendingAmount(from, to)) *
          100
      ) / 100
    );
  }

  return {
    simplify,
    balances,
    debts,
    pendingAmount,
    remainingDebt,
  };
}
