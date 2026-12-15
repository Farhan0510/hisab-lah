import Link from "next/link";
import { allocateCents } from "@/lib/fx-convert";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import EditExpenseForm from "./edit-expense-form";
import BottomNav from "../../../bottom-nav";

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{
    id: string;
    expenseId: string;
  }>;
}) {
  const { id, expenseId } =
    await params;

  const supabase =
    await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: expense },
    { data: membersData },
    {
      data: customCategoriesData,
    },
    { data: splitsData },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        "id, name, created_by, base_currency"
      )
      .eq("id", id)
      .single(),

    supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        split_method,
        is_itemized,
        itemized_adjustment,
        balance_group,
        expense_date,
        notes,
        receipt_url,
        created_by,
        original_currency,
        original_amount,
        fx_rate
        `
      )
      .eq("id", expenseId)
      .eq("house_id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("house_categories")
      .select(
        `
        id,
        name,
        emoji
        `
      )
      .eq("house_id", id)
      .order("name"),

    supabase
      .from("expense_splits")
      .select(
        `
        member_id,
        amount_owed
        `
      )
      .eq(
        "expense_id",
        expenseId
      ),
  ]);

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
  // EXPENSE
  // =========================================

  if (!expense) {
    redirect(
      `/house/${id}/expenses`
    );
  }

  // =========================================
  // PERMISSION
  // =========================================

  const canEdit =
    house.created_by ===
      user.id ||
    expense.created_by ===
      user.id;

  if (!canEdit) {
    redirect(
      `/house/${id}/expenses/${expenseId}`
    );
  }

  // =========================================
  // MEMBERS
  // =========================================

  const members =
    membersData ?? [];

  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

  // =========================================
  // CURRENT SPLITS
  // =========================================

  const splits =
    splitsData ?? [];

  // =========================================
  // ITEMIZED DATA + PRIVATE RECEIPT (parallel)
  // =========================================

  type InitialItem = {
    id: string;
    name: string;
    quantity: number | string;
    total_amount: number | string;
    sort_order: number;
    memberIds: string[];
  };

  const [
    initialItems,
    receiptSignedUrl,
  ] = await Promise.all([
    expense.is_itemized
      ? supabase
          .from("expense_items")
          .select(
            `
            id,
            name,
            quantity,
            total_amount,
            original_total_amount,
            sort_order,
            expense_item_splits (
              member_id
            )
            `
          )
          .eq(
            "expense_id",
            expenseId
          )
          .order("sort_order")
          .then(
            ({ data }) =>
              (
                (data ?? []) as {
                  id: string;
                  name: string;
                  quantity: number | string;
                  total_amount: number | string;
                  original_total_amount: number | string | null;
                  sort_order: number;
                  expense_item_splits:
                    | {
                        member_id: string;
                      }[]
                    | null;
                }[]
              ).map(
                (item): InitialItem => ({
                  id: item.id,
                  name: item.name,
                  quantity: item.quantity,
                  total_amount:
                    item.original_total_amount ??
                    item.total_amount,
                  sort_order:
                    item.sort_order,
                  memberIds: (
                    item.expense_item_splits ??
                    []
                  ).map(
                    (split) =>
                      split.member_id
                  ),
                })
              )
          )
      : Promise.resolve(
          [] as InitialItem[]
        ),

    expense.receipt_url
      ? supabase.storage
          .from("receipts")
          .createSignedUrl(
            expense.receipt_url,
            60 * 10
          )
          .then(
            ({ data }) =>
              data?.signedUrl ?? null
          )
      : Promise.resolve(null),
  ]);

  // Stored amounts are in the house currency. The form edits
  // the amounts as originally entered, so show those: the
  // original total, and the stored split re-expressed in the
  // original currency (largest remainder, sums exactly).
  const originalCurrency =
    expense.original_currency ||
    house.base_currency;

  const isForeignExpense =
    originalCurrency !==
    house.base_currency;

  const originalTotalCents = Math.round(
    Number(
      expense.original_amount ??
        expense.amount
    ) * 100
  );

  const formExpense = {
    ...expense,
    amount: isForeignExpense
      ? originalTotalCents / 100
      : expense.amount,
  };

  const formSplits = isForeignExpense
    ? (() => {
        const shares = allocateCents(
          originalTotalCents,
          splits.map((split) =>
            Math.round(
              Number(
                split.amount_owed
              ) * 100
            )
          )
        );

        return splits.map(
          (split, index) => ({
            ...split,
            amount_owed:
              shares[index] / 100,
          })
        );
      })()
    : splits;

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        <Link
          href={`/house/${id}/expenses/${expenseId}`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Edit expense
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            {expense.is_itemized
              ? "Update the items, assignments, details or receipt."
              : "Update the expense details, split or receipt."}
          </p>
        </header>

        <EditExpenseForm
          currency={house.base_currency}
          houseId={id}
          initialCurrency={originalCurrency}
          initialFxRate={String(
            Number(
              expense.fx_rate ?? 1
            )
          )}
          expense={formExpense}
          members={members}
          splits={formSplits}
          initialItems={
            initialItems
          }
          customCategories={
            customCategories
          }
          receiptSignedUrl={
            receiptSignedUrl
          }
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}