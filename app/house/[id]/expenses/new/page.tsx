import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ExpenseForm from "./expense-form";
import BottomNav from "../../bottom-nav";

export default async function NewExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
  recurring?: string;
  duplicate?: string;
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
  // VERIFY CURRENT USER IS A LINKED MEMBER
  // =========================================

  const {
    data: currentMember,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // ROOMMATES
  // =========================================

  const { data: membersData } =
    await supabase
      .from("house_members")
      .select(
        `
        id,
        display_name
        `
      )
      .eq("house_id", id)
      .order("created_at");

  const members =
    membersData ?? [];


  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const {
    data: customCategoriesData,
  } = await supabase
    .from("house_categories")
    .select(
      `
      id,
      name,
      emoji
      `
    )
    .eq("house_id", id)
    .order("name");

  const customCategories =
    customCategoriesData ?? [];

  // =========================================
  // OPTIONAL RECURRING BILL PREFILL
  // =========================================

    type ExpensePrefill = {
    recurringBillId?: string;
    source:
      | "recurring"
      | "duplicate";
    title: string;
    category: string;
    amount: string;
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
  };

  let expensePrefill:
    | ExpensePrefill
    | undefined;
    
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

      const splitValues: Record<
        string,
        string
      > = {};

      for (const split of recurringSplits) {
        if (
          split.split_value !==
            null &&
          split.split_value !==
            undefined
        ) {
          splitValues[
            split.member_id
          ] = String(
            split.split_value
          );
        }
      }

      expensePrefill = {
  source: "recurring",
        recurringBillId:
          recurringBill.id,

        title:
          recurringBill.title,

        category:
          recurringBill.category,

        amount: String(
          recurringBill.amount
        ),

        paidBy:
          recurringBill.paid_by,

        splitMethod:
          recurringBill.split_method,

        participantIds,

        splitValues,

        notes:
          recurringBill.notes ||
          "",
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
        notes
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
      const {
        data: sourceSplitsData,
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
        sourceSplitsData ?? [];

      const participantIds =
        sourceSplits.map(
          (split) =>
            split.member_id
        );

      const splitValues: Record<
        string,
        string
      > = {};

      const totalAmount =
        Number(
          sourceExpense.amount
        );

      for (
        const split of sourceSplits
      ) {
        const splitAmount =
          Number(
            split.amount_owed
          );

        if (
          sourceExpense.split_method ===
          "exact"
        ) {
          splitValues[
            split.member_id
          ] =
            splitAmount.toFixed(
              2
            );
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
           * Expense rows only store the final
           * amount owed, not the original share
           * numbers. Using those amounts as
           * relative shares preserves the same
           * proportions when duplicated.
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

        title:
          sourceExpense.title,

        category:
          sourceExpense.category,

        amount:
          String(
            sourceExpense.amount
          ),

        paidBy:
          sourceExpense.paid_by,

        splitMethod:
          sourceExpense.split_method,

        participantIds,

        splitValues,

        notes:
          sourceExpense.notes ||
          "",
      };
    }
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/expenses`}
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
            Add expense
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Add a household cost and choose how it should be split.
          </p>
        </header>

               {/* PREFILL NOTICE */}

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
                : "Duplicating an expense"}
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              {expensePrefill.source ===
              "recurring"
                ? "Review the amount and split before saving the actual expense."
                : "The details and split were copied. The date is set to today and the original receipt and comments are not copied."}
            </p>
          </div>
        )}

        {/* FORM */}

        <ExpenseForm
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