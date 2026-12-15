import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";


function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

type GroceryRun = {
  id: string;
  title: string;
  shopping_date: string;
  status: "draft" | "completed";
  expense_id: string | null;
  created_at: string;
  currency: string;
};

type GroceryItem = {
  id: string;
  grocery_run_id: string;
  amount: number | string;
};

type GroceryRunMember = {
  grocery_run_id: string;
  member_id: string;
};

type LinkedExpense = {
  id: string;
  title: string;
  amount: number | string;
  expense_date: string;
};

type LinkedExpenseItem = {
  id: string;
  expense_id: string;
};

export default async function GroceriesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user. Run items and
  // participants are embedded in the runs query.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    {
      data: runsData,
      error: runsError,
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
      .select("id, user_id")
      .eq("house_id", id),

    supabase
      .from("grocery_runs")
      .select(
        `
        id,
        title,
        shopping_date,
        status,
        expense_id,
        created_at,
        currency,
        grocery_items (
          id,
          grocery_run_id,
          amount
        ),
        grocery_run_members (
          grocery_run_id,
          member_id
        )
        `
      )
      .eq("house_id", id)
      .order("shopping_date", {
        ascending: false,
      })
      .order("created_at", {
        ascending: false,
      }),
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
  // MEMBERSHIP
  // =========================================

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember = (
    membersData ?? []
  ).find(
    (member) => member.user_id === user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // GROCERY RUNS
  // =========================================

  if (runsError) {
    return (
      <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
        <div className="mx-auto max-w-md">
          <Link
            href={`/house/${id}`}
            className="text-sm text-[var(--text-muted)]"
          >
            ← Back
          </Link>

          <div className="mt-6 rounded-[18px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5">
            <p className="font-semibold">
              Could not load grocery runs.
            </p>

            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Check the grocery database setup and try again.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const runRows = (runsData ?? []) as (GroceryRun & {
    grocery_items: GroceryItem[] | null;
    grocery_run_members: GroceryRunMember[] | null;
  })[];

  // Only rendered on the server, so the embedded
  // arrays can stay on the run objects.
  const runs: GroceryRun[] = runRows;

  // =========================================
  // ITEMS + PARTICIPANTS (embedded above)
  // =========================================

  const items: GroceryItem[] = runRows.flatMap(
    (run) => run.grocery_items ?? []
  );

  const runMembers: GroceryRunMember[] = runRows.flatMap(
    (run) => run.grocery_run_members ?? []
  );

  // =========================================
  // LINKED COMPLETED EXPENSES
  // =========================================

  const linkedExpenseIds =
    runs
      .filter(
        (run) =>
          run.status === "completed" &&
          Boolean(run.expense_id)
      )
      .map(
        (run) =>
          run.expense_id as string
      );

  let linkedExpenses: LinkedExpense[] = [];
  let linkedExpenseItems: LinkedExpenseItem[] = [];

  if (linkedExpenseIds.length > 0) {
    const [
      linkedExpensesResult,
      linkedExpenseItemsResult,
    ] = await Promise.all([
      supabase
        .from("expenses")
        .select(
          `
          id,
          title,
          amount,
          expense_date
          `
        )
        .eq("house_id", id)
        .in("id", linkedExpenseIds),

      supabase
        .from("expense_items")
        .select(
          `
          id,
          expense_id
          `
        )
        .in("expense_id", linkedExpenseIds),
    ]);

    linkedExpenses =
      (linkedExpensesResult.data ?? []) as LinkedExpense[];

    linkedExpenseItems =
      (linkedExpenseItemsResult.data ?? []) as LinkedExpenseItem[];
  }

  const linkedExpenseMap =
    new Map(
      linkedExpenses.map(
        (expense) => [
          expense.id,
          expense,
        ]
      )
    );

  const linkedExpenseItemCountMap =
    new Map<string, number>();

  for (const item of linkedExpenseItems) {
    linkedExpenseItemCountMap.set(
      item.expense_id,
      (
        linkedExpenseItemCountMap.get(
          item.expense_id
        ) ?? 0
      ) + 1
    );
  }

  // =========================================
  // SUMMARY
  // =========================================

  const draftRuns = runs.filter(
    (run) => run.status === "draft"
  );

  const completedRuns = runs.filter(
    (run) =>
      run.status === "completed" &&
      Boolean(run.expense_id) &&
      linkedExpenseMap.has(
        run.expense_id as string
      )
  );

  const runStats = new Map<
    string,
    {
      itemCount: number;
      total: number;
      participantCount: number;
    }
  >();

  for (const run of runs) {
    runStats.set(run.id, {
      itemCount: 0,
      total: 0,
      participantCount: 0,
    });
  }

  for (const item of items) {
    const stats = runStats.get(
      item.grocery_run_id
    );

    if (!stats) {
      continue;
    }

    stats.itemCount += 1;
    stats.total += Number(item.amount);
  }

  for (const member of runMembers) {
    const stats = runStats.get(
      member.grocery_run_id
    );

    if (!stats) {
      continue;
    }

    stats.participantCount += 1;
  }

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

          <div className="mt-1 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[28px] font-semibold tracking-[-0.035em]">
                Groceries
              </h1>

              <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
                Build a shopping run, assign each item, then turn it into one itemized expense.
              </p>
            </div>

            <Link
              href={`/house/${id}/groceries/new`}
              className="mb-1 shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[#0b0d10] transition active:scale-95"
            >
              + New
            </Link>
          </div>
        </header>

        {/* SUMMARY */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
            <div className="pr-4">
              <p className="text-xs text-[var(--text-muted)]">
                Draft runs
              </p>

              <p className="mt-1.5 text-xl font-semibold">
                {draftRuns.length}
              </p>
            </div>

            <div className="pl-4">
              <p className="text-xs text-[var(--text-muted)]">
                Completed
              </p>

              <p className="mt-1.5 text-xl font-semibold">
                {completedRuns.length}
              </p>
            </div>
          </div>
        </section>

        {/* DRAFTS */}

        {draftRuns.length > 0 && (
          <section className="mt-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Drafts
              </h2>

              <span className="text-xs text-[var(--text-muted)]">
                Continue shopping
              </span>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {draftRuns.map(
                (run, index) => {
                  const stats =
                    runStats.get(run.id) ?? {
                      itemCount: 0,
                      total: 0,
                      participantCount: 0,
                    };

                  return (
                    <Link
                      key={run.id}
                      href={`/house/${id}/groceries/${run.id}`}
                      className={`flex items-center gap-3 px-4 py-4 transition hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg">
                        🛒
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {run.title}
                          </p>

                          <span className="rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--warning)]">
                            Draft
                          </span>
                        </div>

                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {formatDate(
                            run.shopping_date
                          )}
                          {" · "}
                          {stats.itemCount}{" "}
                          {stats.itemCount === 1
                            ? "item"
                            : "items"}
                          {" · "}
                          {stats.participantCount}{" "}
                          {stats.participantCount === 1
                            ? "person"
                            : "people"}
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
                          {formatMoney(
                            stats.total,
                            run.currency ||
                              house.base_currency
                          )}
                        </p>

                        <span className="mt-1 block text-[var(--accent)]">
                          ›
                        </span>
                      </div>
                    </Link>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* COMPLETED */}

        {completedRuns.length > 0 && (
          <section className="mt-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Completed
              </h2>

              <span className="text-xs text-[var(--text-muted)]">
                Grocery history
              </span>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {completedRuns.map(
                (run, index) => {
                  const stats =
                    runStats.get(run.id) ?? {
                      itemCount: 0,
                      total: 0,
                      participantCount: 0,
                    };

                  const linkedExpense =
                    run.expense_id
                      ? linkedExpenseMap.get(
                          run.expense_id
                        )
                      : null;

                  if (!linkedExpense) {
                    return null;
                  }

                  const completedItemCount =
                    linkedExpenseItemCountMap.get(
                      linkedExpense.id
                    ) ?? stats.itemCount;

                  const href =
                    `/house/${id}/expenses/${linkedExpense.id}`;

                  return (
                    <Link
                      key={run.id}
                      href={href}
                      className={`flex items-center gap-3 px-4 py-4 transition hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-raised)] text-lg">
                        🛍️
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">
                            {linkedExpense.title}
                          </p>

                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                            Completed
                          </span>
                        </div>

                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {formatDate(
                            linkedExpense.expense_date
                          )}
                          {" · "}
                          {completedItemCount}{" "}
                          {completedItemCount === 1
                            ? "item"
                            : "items"}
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
                          {money(Number(linkedExpense.amount))}
                        </p>

                        <span className="mt-1 block text-[var(--text-muted)]">
                          ›
                        </span>
                      </div>
                    </Link>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* EMPTY STATE */}

        {runs.length === 0 && (
          <section className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-xl">
              🛒
            </div>

            <p className="mt-4 font-semibold">
              No grocery runs yet
            </p>

            <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
              Start a grocery run, add items and choose exactly who shares each one.
            </p>

            <Link
              href={`/house/${id}/groceries/new`}
              className="mt-5 inline-flex rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10]"
            >
              Start grocery run
            </Link>
          </section>
        )}

        {/* INFO */}

        <div className="mt-5 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            Completed grocery runs follow their linked itemized expense, so later expense edits stay reflected here too.
          </p>
        </div>

        <BottomNav houseId={id} />
      </div>
    </main>
  );
}