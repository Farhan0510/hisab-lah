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

  let recurringPrefill:
    | {
        recurringBillId: string;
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
      }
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

      recurringPrefill = {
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

        {/* RECURRING PREFILL NOTICE */}

        {recurringPrefill && (
          <div className="mt-5 rounded-[14px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--warning)]">
              Filled from recurring bill
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              Review the amount and split before saving the actual expense.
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
            recurringPrefill
          }
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}