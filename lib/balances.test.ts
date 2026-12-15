import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  calculateBalances,
  calculateDirectDebts,
  calculateGroupBalances,
  calculateGroupDirectDebts,
  computeDebts,
  simplifyDebts,
  type Debt,
  type Expense,
  type ExpenseSplit,
  type Member,
  type Settlement,
} from "./balances.ts";
import {
  calculateBalances as legacyCalculateBalances,
  simplifyDebts as legacySimplifyDebts,
} from "./__fixtures__/balances.legacy.ts";

const members: Member[] = ["A", "B", "C", "D"].map(
  (id) => ({ id, display_name: id })
);

let nextId = 0;

function expense(
  paidBy: string,
  amount: number,
  shares: Record<string, number>,
  group: "big_bill" | "daily" = "daily"
) {
  const id = `e${nextId++}`;

  const e: Expense = {
    id,
    title: id,
    category: "x",
    amount,
    paid_by: paidBy,
    expense_date: "2026-01-01",
    notes: null,
    balance_group: group,
  };

  const s: ExpenseSplit[] = Object.entries(
    shares
  ).map(([member_id, amount_owed]) => ({
    expense_id: id,
    member_id,
    amount_owed,
  }));

  return { e, s };
}

function pay(
  from: string,
  to: string,
  amount: number
): Settlement {
  return {
    id: `s${nextId++}`,
    from_member: from,
    to_member: to,
    amount,
    settlement_date: "2026-01-02",
  };
}

function build(
  list: ReturnType<typeof expense>[]
) {
  return {
    expenses: list.map((x) => x.e),
    splits: list.flatMap((x) => x.s),
  };
}

// Plan scenario:
// E1 B pays 120 split 4 ways, E2 C pays 60 B/C,
// E3 A pays 40 A/D.
function planScenario() {
  return build([
    expense("B", 120, { A: 30, B: 30, C: 30, D: 30 }, "big_bill"),
    expense("C", 60, { B: 30, C: 30 }),
    expense("A", 40, { A: 20, D: 20 }),
  ]);
}

function sorted(debts: Debt[]) {
  return [...debts]
    .map((d) => `${d.fromMemberId}>${d.toMemberId}:${d.amount}`)
    .sort();
}

// Net per person implied by a debt list.
function netFromDebts(debts: Debt[]) {
  const net: Record<string, number> = {};

  for (const d of debts) {
    net[d.fromMemberId] =
      (net[d.fromMemberId] ?? 0) - d.amount;
    net[d.toMemberId] =
      (net[d.toMemberId] ?? 0) + d.amount;
  }

  return net;
}

function assertNetsMatch(
  debts: Debt[],
  balances: Record<string, number>
) {
  const net = netFromDebts(debts);

  for (const id of Object.keys(balances)) {
    assert.ok(
      Math.abs((net[id] ?? 0) - balances[id]) < 0.005,
      `net mismatch for ${id}: debts ${net[id] ?? 0} vs balance ${balances[id]}`
    );
  }
}

describe("direct debts", () => {
  it("1. no payments: pairwise, B-C cancel", () => {
    const { expenses, splits } = planScenario();

    assert.deepEqual(
      sorted(calculateDirectDebts(expenses, splits, [])),
      ["A>B:30", "D>A:20", "D>B:30"]
    );
  });

  it("2. simplified mode redirects through B", () => {
    const { expenses, splits } = planScenario();

    const { debts } = computeDebts(
      members, expenses, splits, [], true
    );

    assert.deepEqual(sorted(debts), ["A>B:10", "D>B:50"]);
  });

  it("3. per-person net is identical in both modes", () => {
    const { expenses, splits } = planScenario();

    const direct = computeDebts(members, expenses, splits, [], false);
    const simple = computeDebts(members, expenses, splits, [], true);

    assert.deepEqual(direct.balances, simple.balances);
    assert.deepEqual(direct.balances, { A: -10, B: 60, C: 0, D: -50 });
    assertNetsMatch(direct.debts, direct.balances);
    assertNetsMatch(simple.debts, simple.balances);
  });

  it("4. a payment only affects its own pair", () => {
    const { expenses, splits } = planScenario();
    const settlements = [pay("D", "B", 30)];

    const direct = computeDebts(members, expenses, splits, settlements, false);
    const simple = computeDebts(members, expenses, splits, settlements, true);

    assert.deepEqual(sorted(direct.debts), ["A>B:30", "D>A:20"]);
    assert.deepEqual(sorted(simple.debts), ["A>B:10", "D>B:20"]);
    assert.deepEqual(direct.balances, simple.balances);
    assertNetsMatch(direct.debts, direct.balances);
  });

  it("5. payment in the other pair leaves the rest alone", () => {
    const { expenses, splits } = planScenario();

    const debts = calculateDirectDebts(expenses, splits, [pay("D", "A", 20)]);

    assert.deepEqual(sorted(debts), ["A>B:30", "D>B:30"]);
  });

  it("6. overpayment flips the pair", () => {
    const { expenses, splits } = planScenario();

    const debts = calculateDirectDebts(expenses, splits, [pay("D", "A", 25)]);

    assert.ok(sorted(debts).includes("A>D:5"));
  });

  it("7. payer excluded from the split", () => {
    const { expenses, splits } = build([
      expense("A", 30, { B: 15, C: 15 }),
    ]);

    assert.deepEqual(
      sorted(calculateDirectDebts(expenses, splits, [])),
      ["B>A:15", "C>A:15"]
    );
  });

  it("8. rounding: 33.34 / 33.33 / 33.33 in exact cents", () => {
    const { expenses, splits } = build([
      expense("A", 100, { A: 33.34, B: 33.33, C: 33.33 }),
    ]);

    assert.deepEqual(
      sorted(calculateDirectDebts(expenses, splits, [])),
      ["B>A:33.33", "C>A:33.33"]
    );
  });

  it("9. group direct debts ignore settlements, nets match group balances", () => {
    const { expenses, splits } = planScenario();

    const big = calculateGroupDirectDebts(expenses, splits, "big_bill");
    const daily = calculateGroupDirectDebts(expenses, splits, "daily");

    assert.deepEqual(sorted(big), ["A>B:30", "C>B:30", "D>B:30"]);
    assertNetsMatch(big, calculateGroupBalances(members, expenses, splits, "big_bill"));
    assertNetsMatch(daily, calculateGroupBalances(members, expenses, splits, "daily"));
  });
});

// ---- seeded random scenarios ----

function rng(seed: number) {
  let s = seed;

  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function randomScenario(seed: number) {
  const r = rng(seed);
  const n = 3 + Math.floor(r() * 3);
  const ms: Member[] = Array.from({ length: n }, (_, i) => ({
    id: `M${i}`,
    display_name: `M${i}`,
  }));

  const list: ReturnType<typeof expense>[] = [];

  for (let k = 0; k < 10; k++) {
    const payer = ms[Math.floor(r() * n)].id;
    const totalCents = 100 + Math.floor(r() * 20000);
    const who = ms.filter(() => r() < 0.7);

    if (who.length === 0) continue;

    // largest-remainder-like: base share + leftover cents to first
    const base = Math.floor(totalCents / who.length);
    let left = totalCents - base * who.length;
    const shares: Record<string, number> = {};

    for (const m of who) {
      shares[m.id] = (base + (left-- > 0 ? 1 : 0)) / 100;
    }

    list.push(expense(payer, totalCents / 100, shares, r() < 0.5 ? "big_bill" : "daily"));
  }

  const settlements: Settlement[] = [];

  for (let k = 0; k < 4; k++) {
    const a = ms[Math.floor(r() * n)].id;
    const b = ms[Math.floor(r() * n)].id;

    if (a !== b) {
      settlements.push(pay(a, b, Math.round(r() * 5000) / 100));
    }
  }

  return { ms, ...build(list), settlements };
}

describe("invariants over random scenarios", () => {
  it("direct and simplified debts both reproduce calculateBalances", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { ms, expenses, splits, settlements } = randomScenario(seed);

      const direct = computeDebts(ms, expenses, splits, settlements, false);
      const simple = computeDebts(ms, expenses, splits, settlements, true);

      assert.deepEqual(direct.balances, simple.balances, `seed ${seed}`);
      assertNetsMatch(direct.debts, direct.balances);
      assertNetsMatch(simple.debts, simple.balances);

      // No pair appears in both directions.
      const keys = new Set(direct.debts.map((d) => [d.fromMemberId, d.toMemberId].sort().join("|")));
      assert.equal(keys.size, direct.debts.length, `seed ${seed}`);
    }
  });
});

describe("simplified mode is unchanged from before direct debts", () => {
  it("golden output for the plan scenario", () => {
    const { expenses, splits } = planScenario();

    const balances = calculateBalances(members, expenses, splits, []);

    assert.deepEqual(balances, { A: -10, B: 60, C: 0, D: -50 });
    assert.deepEqual(simplifyDebts(balances), [
      { fromMemberId: "D", toMemberId: "B", amount: 50 },
      { fromMemberId: "A", toMemberId: "B", amount: 10 },
    ]);
  });

  it("matches the frozen pre-branch implementation on 300 random scenarios", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { ms, expenses, splits, settlements } = randomScenario(seed);

      const now = computeDebts(ms, expenses, splits, settlements, true);
      const oldBalances = legacyCalculateBalances(ms, expenses, splits, settlements);

      assert.deepEqual(now.balances, oldBalances, `seed ${seed}`);
      assert.deepEqual(now.debts, legacySimplifyDebts(oldBalances), `seed ${seed}`);
    }
  });
});
