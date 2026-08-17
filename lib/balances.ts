export type Member = {
  id: string;
  display_name: string;
};

export type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number | string;
  paid_by: string;
  expense_date: string;
  notes: string | null;
};

export type ExpenseSplit = {
  expense_id: string;
  member_id: string;
  amount_owed: number | string;
};

export type Settlement = {
  id: string;
  from_member: string;
  to_member: string;
  amount: number | string;
  settlement_date: string;
};

export type Debt = {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
};

export function calculateBalances(
  members: Member[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  settlements: Settlement[]
) {
  const balances: Record<string, number> = {};

  for (const member of members) {
    balances[member.id] = 0;
  }

  // =========================================
  // EXPENSES
  //
  // Payer receives credit for the full amount.
  // Each participant owes their split.
  // =========================================

  for (const expense of expenses) {
    const amount = Number(expense.amount);

    balances[expense.paid_by] =
      (balances[expense.paid_by] || 0) + amount;
  }

  for (const split of splits) {
    const amountOwed = Number(split.amount_owed);

    balances[split.member_id] =
      (balances[split.member_id] || 0) - amountOwed;
  }

  // =========================================
  // SETTLEMENTS
  //
  // Example:
  // Ahad pays Farhan RM20.
  //
  // Ahad owes RM20 less.
  // Farhan should receive RM20 less.
  // =========================================

  for (const settlement of settlements) {
    const amount = Number(settlement.amount);

    balances[settlement.from_member] =
      (balances[settlement.from_member] || 0) + amount;

    balances[settlement.to_member] =
      (balances[settlement.to_member] || 0) - amount;
  }

  // Avoid tiny floating point leftovers.
  for (const memberId of Object.keys(balances)) {
    balances[memberId] =
      Math.round(balances[memberId] * 100) / 100;
  }

  return balances;
}

export function simplifyDebts(
  balances: Record<string, number>
): Debt[] {
  const creditors = Object.entries(balances)
    .filter(([, balance]) => balance > 0.009)
    .map(([memberId, balance]) => ({
      memberId,
      amount: Math.round(balance * 100),
    }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = Object.entries(balances)
    .filter(([, balance]) => balance < -0.009)
    .map(([memberId, balance]) => ({
      memberId,
      amount: Math.round(Math.abs(balance) * 100),
    }))
    .sort((a, b) => b.amount - a.amount);

  const debts: Debt[] = [];

  let debtorIndex = 0;
  let creditorIndex = 0;

  while (
    debtorIndex < debtors.length &&
    creditorIndex < creditors.length
  ) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];

    const transferCents = Math.min(
      debtor.amount,
      creditor.amount
    );

    if (transferCents > 0) {
      debts.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amount: transferCents / 100,
      });
    }

    debtor.amount -= transferCents;
    creditor.amount -= transferCents;

    if (debtor.amount === 0) {
      debtorIndex++;
    }

    if (creditor.amount === 0) {
      creditorIndex++;
    }
  }

  return debts;
}