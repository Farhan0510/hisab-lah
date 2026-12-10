import type { ExpenseSplit } from "@/lib/balances";

// Expenses are fetched with their splits embedded
// (`expense_splits ( ... )`) to save a round trip and to
// avoid long `.in("expense_id", [...])` URLs. This flattens
// them back to the two arrays the balance helpers expect.
//
// Split defaults to ExpenseSplit; pass it explicitly when
// the embed selects other columns.

export function separateEmbeddedSplits<
  Split = ExpenseSplit,
  Row extends {
    expense_splits?: unknown;
  } = {
    expense_splits?: unknown;
  },
>(
  rows: Row[] | null | undefined
) {
  const expenses: Omit<
    Row,
    "expense_splits"
  >[] = [];

  const splits: Split[] = [];

  for (const row of rows ?? []) {
    const {
      expense_splits: embedded,
      ...expense
    } = row;

    expenses.push(expense);

    if (Array.isArray(embedded)) {
      splits.push(
        ...(embedded as Split[])
      );
    }
  }

  return {
    expenses,
    splits,
  };
}
