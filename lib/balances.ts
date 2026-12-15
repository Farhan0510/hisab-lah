export type Member = {
  id: string;
  display_name: string;
};

export type BalanceGroup =
  | "big_bill"
  | "daily";

export type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number | string;
  paid_by: string;
  expense_date: string;
  notes: string | null;

  balance_group?:
    BalanceGroup;
};

export type ExpenseSplit = {
  expense_id: string;
  member_id: string;
  amount_owed:
    | number
    | string;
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
  const balances:
    Record<string, number> =
    {};

  for (
    const member of members
  ) {
    balances[
      member.id
    ] = 0;
  }

  // =========================================
  // EXPENSES
  // =========================================

  for (
    const expense of expenses
  ) {
    const amount =
      Number(
        expense.amount
      );

    balances[
      expense.paid_by
    ] =
      (
        balances[
          expense.paid_by
        ] || 0
      ) +
      amount;
  }

  for (
    const split of splits
  ) {
    const amountOwed =
      Number(
        split.amount_owed
      );

    balances[
      split.member_id
    ] =
      (
        balances[
          split.member_id
        ] || 0
      ) -
      amountOwed;
  }

  // =========================================
  // SETTLEMENTS
  // =========================================

  for (
    const settlement of settlements
  ) {
    const amount =
      Number(
        settlement.amount
      );

    balances[
      settlement.from_member
    ] =
      (
        balances[
          settlement.from_member
        ] || 0
      ) +
      amount;

    balances[
      settlement.to_member
    ] =
      (
        balances[
          settlement.to_member
        ] || 0
      ) -
      amount;
  }

  for (
    const memberId of
    Object.keys(
      balances
    )
  ) {
    balances[
      memberId
    ] =
      Math.round(
        balances[
          memberId
        ] * 100
      ) / 100;
  }

  return balances;
}

// =========================================
// BALANCES FOR ONE EXPENSE GROUP
//
// These intentionally do NOT apply generic
// settlements. A normal settlement is not
// currently tagged as Big bill or Daily.
// =========================================

export function calculateGroupBalances(
  members: Member[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  balanceGroup:
    BalanceGroup
) {
  const groupExpenses =
    expenses.filter(
      (expense) =>
        expense.balance_group ===
        balanceGroup
    );

  const groupExpenseIds =
    new Set(
      groupExpenses.map(
        (expense) =>
          expense.id
      )
    );

  const groupSplits =
    splits.filter(
      (split) =>
        groupExpenseIds.has(
          split.expense_id
        )
    );

  return calculateBalances(
    members,
    groupExpenses,
    groupSplits,
    []
  );
}

export function simplifyDebts(
  balances:
    Record<string, number>
): Debt[] {
  const creditors =
    Object.entries(
      balances
    )
      .filter(
        (
          [, balance]
        ) =>
          balance >
          0.009
      )
      .map(
        ([
          memberId,
          balance,
        ]) => ({
          memberId,
          amount:
            Math.round(
              balance *
                100
            ),
        })
      )
      .sort(
        (a, b) =>
          b.amount -
          a.amount
      );

  const debtors =
    Object.entries(
      balances
    )
      .filter(
        (
          [, balance]
        ) =>
          balance <
          -0.009
      )
      .map(
        ([
          memberId,
          balance,
        ]) => ({
          memberId,
          amount:
            Math.round(
              Math.abs(
                balance
              ) * 100
            ),
        })
      )
      .sort(
        (a, b) =>
          b.amount -
          a.amount
      );

  const debts:
    Debt[] = [];

  let debtorIndex =
    0;

  let creditorIndex =
    0;

  while (
    debtorIndex <
      debtors.length &&
    creditorIndex <
      creditors.length
  ) {
    const debtor =
      debtors[
        debtorIndex
      ];

    const creditor =
      creditors[
        creditorIndex
      ];

    const transferCents =
      Math.min(
        debtor.amount,
        creditor.amount
      );

    if (
      transferCents >
      0
    ) {
      debts.push({
        fromMemberId:
          debtor.memberId,

        toMemberId:
          creditor.memberId,

        amount:
          transferCents /
          100,
      });
    }

    debtor.amount -=
      transferCents;

    creditor.amount -=
      transferCents;

    if (
      debtor.amount ===
      0
    ) {
      debtorIndex++;
    }

    if (
      creditor.amount ===
      0
    ) {
      creditorIndex++;
    }
  }

  return debts;
}
// =========================================
// DIRECT (PAIRWISE) DEBTS
//
// X owes Y = X's split shares on expenses Y
// paid, minus Y's shares on expenses X paid,
// minus settlements X -> Y, plus settlements
// Y -> X. Only the net direction of each pair
// is returned. A settlement only affects its
// own pair.
//
// Callers pass confirmed settlements only.
// Per-person totals must still come from
// calculateBalances; this is for the pair list.
// =========================================

function toCents(
  value: number | string
) {
  return Math.round(
    Number(value) * 100
  );
}

export function calculateDirectDebts(
  expenses: Expense[],
  splits: ExpenseSplit[],
  settlements: Settlement[]
): Debt[] {
  const payerByExpense =
    new Map<string, string>();

  for (const expense of expenses) {
    payerByExpense.set(
      expense.id,
      expense.paid_by
    );
  }

  // owe.get(x).get(y) = cents x owes y (gross)
  const owe = new Map<
    string,
    Map<string, number>
  >();

  function add(
    debtor: string,
    creditor: string,
    cents: number
  ) {
    let row = owe.get(debtor);

    if (!row) {
      row = new Map();
      owe.set(debtor, row);
    }

    row.set(
      creditor,
      (row.get(creditor) ?? 0) +
        cents
    );
  }

  for (const split of splits) {
    const payer =
      payerByExpense.get(
        split.expense_id
      );

    if (
      !payer ||
      payer === split.member_id
    ) {
      continue;
    }

    add(
      split.member_id,
      payer,
      toCents(split.amount_owed)
    );
  }

  for (const settlement of settlements) {
    add(
      settlement.from_member,
      settlement.to_member,
      -toCents(settlement.amount)
    );
  }

  const memberIds = new Set<string>();

  for (const [debtor, row] of owe) {
    memberIds.add(debtor);

    for (const creditor of row.keys()) {
      memberIds.add(creditor);
    }
  }

  const ids = [...memberIds].sort();

  const debts: Debt[] = [];

  for (let i = 0; i < ids.length; i++) {
    for (
      let j = i + 1;
      j < ids.length;
      j++
    ) {
      const net =
        (owe.get(ids[i])?.get(ids[j]) ??
          0) -
        (owe.get(ids[j])?.get(ids[i]) ??
          0);

      if (net > 0) {
        debts.push({
          fromMemberId: ids[i],
          toMemberId: ids[j],
          amount: net / 100,
        });
      } else if (net < 0) {
        debts.push({
          fromMemberId: ids[j],
          toMemberId: ids[i],
          amount: -net / 100,
        });
      }
    }
  }

  return debts.sort(
    (a, b) => b.amount - a.amount
  );
}

// Pair debts for one expense group. Like
// calculateGroupBalances, settlements are
// intentionally not applied.
export function calculateGroupDirectDebts(
  expenses: Expense[],
  splits: ExpenseSplit[],
  balanceGroup: BalanceGroup
): Debt[] {
  const groupExpenses =
    expenses.filter(
      (expense) =>
        expense.balance_group ===
        balanceGroup
    );

  const ids = new Set(
    groupExpenses.map(
      (expense) => expense.id
    )
  );

  return calculateDirectDebts(
    groupExpenses,
    splits.filter((split) =>
      ids.has(split.expense_id)
    ),
    []
  );
}

// =========================================
// ONE ENTRY POINT
//
// balances: always calculateBalances (same in
// both modes). debts: direct pairs by default,
// or the simplified list when simplify is true.
// =========================================

export function computeDebts(
  members: Member[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  confirmedSettlements: Settlement[],
  simplify: boolean
) {
  const balances =
    calculateBalances(
      members,
      expenses,
      splits,
      confirmedSettlements
    );

  const debts = simplify
    ? simplifyDebts(balances)
    : calculateDirectDebts(
        expenses,
        splits,
        confirmedSettlements
      );

  return {
    balances,
    debts,
  };
}
