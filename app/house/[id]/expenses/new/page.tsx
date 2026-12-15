import Link from "next/link";
import { allocateCents } from "@/lib/fx-convert";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ExpenseForm from "./expense-form";
import BottomNav from "../../bottom-nav";

export default async function NewExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    recurring?: string;
    duplicate?: string;
  }>;
}) {
  const { id } =
    await params;

  const query =
    await searchParams;

  const supabase =
    await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    {
      data: customCategoriesData,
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
      .select(
        `
        id,
        display_name,
        user_id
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
  // VERIFY CURRENT USER
  // =========================================

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember =
    (membersData ?? []).find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // ROOMMATES
  // =========================================

  // user_id was only needed for the check above;
  // the form receives the same shape as before.
  const members =
    (membersData ?? []).map(
      (member) => ({
        id: member.id,
        display_name:
          member.display_name,
      })
    );

  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

  // =========================================
  // PREFILL TYPE
  // =========================================

  type ExpensePrefill = {
    recurringBillId?: string;
    source:
      | "recurring"
      | "duplicate";
      balanceGroup:
  | "big_bill"
  | "daily";
    title: string;
    category: string;
    amount: string;
    currency?: string;
    fxRate?: string;
    paidBy: string;
    splitMethod:
      | "equal"
      | "exact"
      | "percentage"
      | "shares";
    participantIds: string[];
    splitValues: Record<
      string,
      string
    >;
    notes: string;
    isItemized?: boolean;
    itemizedItems?: {
      name: string;
      quantity: string;
      totalAmount: string;
      memberIds: string[];
    }[];
  };

  let expensePrefill:
    | ExpensePrefill
    | undefined;

  // =========================================
  // OPTIONAL RECURRING BILL PREFILL
  // =========================================

  if (query.recurring) {
    const {
      data: recurringBill,
    } = await supabase
      .from("recurring_bills")
      .select(
        `
        id,
        house_id,
        title,
        category,
        amount,
        currency,
        paid_by,
        split_method,
        notes
        `
      )
      .eq(
        "id",
        query.recurring
      )
      .eq("house_id", id)
      .maybeSingle();

    if (recurringBill) {
      const {
        data:
          recurringSplitsData,
      } = await supabase
        .from(
          "recurring_bill_splits"
        )
        .select(
          `
          member_id,
          split_value
          `
        )
        .eq(
          "recurring_bill_id",
          recurringBill.id
        );

      const recurringSplits =
        recurringSplitsData ?? [];

      const participantIds =
        recurringSplits.map(
          (split) =>
            split.member_id
        );

      const splitValues:
        Record<
          string,
          string
        > = {};

      for (
        const split of
          recurringSplits
      ) {
        if (
          split.split_value !==
            null &&
          split.split_value !==
            undefined
        ) {
          splitValues[
            split.member_id
          ] =
            String(
              split.split_value
            );
        }
      }

      expensePrefill = {
        source:
          "recurring",

        recurringBillId:
          recurringBill.id,

          balanceGroup:
  "big_bill",

        title:
          recurringBill.title,

        category:
          recurringBill.category,

        amount:
          String(
            recurringBill.amount
          ),

        currency:
          recurringBill.currency ||
          house.base_currency,

        paidBy:
          recurringBill.paid_by,

        splitMethod:
          recurringBill.split_method,

        participantIds,

        splitValues,

        notes:
          recurringBill.notes ||
          "",

        isItemized:
          false,
      };
    }
  }

  // =========================================
  // OPTIONAL DUPLICATE EXPENSE PREFILL
  // =========================================

  if (
    query.duplicate &&
    !expensePrefill
  ) {
    const {
      data: sourceExpense,
    } = await supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        split_method,
        notes,
        is_itemized,
        balance_group,
        original_currency,
        original_amount
        `
      )
      .eq(
        "id",
        query.duplicate
      )
      .eq(
        "house_id",
        id
      )
      .maybeSingle();

    if (sourceExpense) {
      // A duplicate is a NEW expense: keep the original currency
      // and amounts, but leave the rate empty so a fresh one is
      // fetched (old rates are never reused).
      const sourceCurrency =
        sourceExpense.original_currency ||
        house.base_currency;

      const sourceIsForeign =
        sourceCurrency !==
        house.base_currency;

      const sourceOriginalAmount =
        sourceIsForeign
          ? Number(
              sourceExpense.original_amount ??
                sourceExpense.amount
            )
          : Number(
              sourceExpense.amount
            );

      // =====================================
      // ITEMIZED DUPLICATE
      // =====================================

      if (
        sourceExpense.is_itemized
      ) {
        const {
          data: itemsData,
        } = await supabase
          .from("expense_items")
          .select(
            `
            id,
            name,
            quantity,
            total_amount,
            original_total_amount,
            sort_order
            `
          )
          .eq(
            "expense_id",
            sourceExpense.id
          )
          .order(
            "sort_order"
          );

        const items =
          itemsData ?? [];

        const itemIds =
          items.map(
            (item) =>
              item.id
          );

        let itemSplits: {
          item_id: string;
          member_id: string;
        }[] = [];

        if (
          itemIds.length > 0
        ) {
          const {
            data:
              itemSplitsData,
          } = await supabase
            .from(
              "expense_item_splits"
            )
            .select(
              `
              item_id,
              member_id
              `
            )
            .in(
              "item_id",
              itemIds
            );

          itemSplits =
            itemSplitsData ??
            [];
        }

        const itemizedItems =
          items.map(
            (item) => ({
              name:
                item.name,

              quantity:
                String(
                  item.quantity
                ),

              totalAmount:
  (
    Number(
      sourceIsForeign
        ? item.original_total_amount ??
            item.total_amount
        : item.total_amount
    ) /
    Math.max(
      Number(
        item.quantity
      ) || 1,
      0.01
    )
  ).toFixed(
    2
  ),
              memberIds:
                itemSplits
                  .filter(
                    (split) =>
                      split.item_id ===
                      item.id
                  )
                  .map(
                    (split) =>
                      split.member_id
                  ),
            })
          );

        const participantIds =
          Array.from(
            new Set(
              itemizedItems.flatMap(
                (item) =>
                  item.memberIds
              )
            )
          );

        expensePrefill = {
          source:
            "duplicate",

            balanceGroup:
  sourceExpense.balance_group ===
  "big_bill"
    ? "big_bill"
    : "daily",

          title:
            sourceExpense.title,

          category:
            sourceExpense.category,

          amount:
            String(
              sourceOriginalAmount
            ),

          currency:
            sourceCurrency,

          paidBy:
            sourceExpense.paid_by,

          splitMethod:
            "exact",

          participantIds,

          splitValues: {},

          notes:
            sourceExpense.notes ||
            "",

          isItemized:
            true,

          itemizedItems,
        };
      }

      // =====================================
      // NORMAL DUPLICATE
      // =====================================

      else {
        const {
          data:
            sourceSplitsData,
        } = await supabase
          .from(
            "expense_splits"
          )
          .select(
            `
            member_id,
            amount_owed
            `
          )
          .eq(
            "expense_id",
            sourceExpense.id
          );

        const sourceSplits =
          sourceSplitsData ??
          [];

        const participantIds =
          sourceSplits.map(
            (split) =>
              split.member_id
          );

        const splitValues:
          Record<
            string,
            string
          > = {};

        const totalAmount =
          Number(
            sourceExpense.amount
          );

        const originalShares =
          sourceIsForeign
            ? allocateCents(
                Math.round(
                  sourceOriginalAmount *
                    100
                ),
                sourceSplits.map(
                  (split) =>
                    Math.round(
                      Number(
                        split.amount_owed
                      ) * 100
                    )
                )
              )
            : null;

        for (
          const split of
            sourceSplits
        ) {
          const splitAmount =
            Number(
              split.amount_owed
            );

          if (
            sourceExpense.split_method ===
            "exact"
          ) {
            const index =
              sourceSplits.indexOf(
                split
              );

            splitValues[
              split.member_id
            ] = (
              originalShares
                ? originalShares[
                    index
                  ] / 100
                : splitAmount
            ).toFixed(2);
          }

          if (
            sourceExpense.split_method ===
            "percentage"
          ) {
            const percentage =
              totalAmount > 0
                ? (
                    splitAmount /
                    totalAmount
                  ) *
                  100
                : 0;

            splitValues[
              split.member_id
            ] =
              percentage.toFixed(
                6
              );
          }

          if (
            sourceExpense.split_method ===
            "shares"
          ) {
            /*
             * Expense rows store final amounts,
             * not the original share values.
             * Reusing final amounts as relative
             * shares preserves the same ratio.
             */
            splitValues[
              split.member_id
            ] =
              splitAmount.toFixed(
                2
              );
          }
        }

        expensePrefill = {
          source:
            "duplicate",

            balanceGroup:
  sourceExpense.balance_group ===
  "big_bill"
    ? "big_bill"
    : "daily",

          title:
            sourceExpense.title,

          category:
            sourceExpense.category,

          amount:
            String(
              sourceOriginalAmount
            ),

          currency:
            sourceCurrency,

          paidBy:
            sourceExpense.paid_by,

          splitMethod:
            sourceExpense.split_method,

          participantIds,

          splitValues,

          notes:
            sourceExpense.notes ||
            "",

          isItemized:
            false,
        };
      }
    }
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        <Link
          href={`/house/${id}/expenses`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Add expense
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Add a household cost and choose how it should be split.
          </p>
        </header>

        {expensePrefill && (
          <div
            className={`mt-5 rounded-[14px] border px-4 py-3 ${
              expensePrefill.source ===
              "recurring"
                ? "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
                : "border-[var(--accent)]/25 bg-[var(--accent-soft)]"
            }`}
          >
            <p
              className={`text-xs font-medium ${
                expensePrefill.source ===
                "recurring"
                  ? "text-[var(--warning)]"
                  : "text-[var(--accent)]"
              }`}
            >
              {expensePrefill.source ===
              "recurring"
                ? "Filled from recurring bill"
                : expensePrefill.isItemized
                ? "Duplicating an itemized expense"
                : "Duplicating an expense"}
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              {expensePrefill.source ===
              "recurring"
                ? "Review the amount and split before saving the actual expense."
                : expensePrefill.isItemized
                ? "The items and roommate assignments were copied. The date is set to today and the original receipt and comments are not copied."
                : "The details and split were copied. The date is set to today and the original receipt and comments are not copied."}
            </p>
          </div>
        )}

        <ExpenseForm
          currency={house.base_currency}
  key={
    query.duplicate
      ? `duplicate-${query.duplicate}`
      : query.recurring
      ? `recurring-${query.recurring}`
      : "new-expense"
  }
  houseId={id}
  members={members}
  customCategories={
    customCategories
  }
  prefill={
    expensePrefill
  }
/>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}