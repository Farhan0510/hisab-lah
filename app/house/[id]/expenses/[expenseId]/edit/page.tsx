import Link from "next/link";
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
  const { id, expenseId } = await params;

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
      .select(
        "id, name, created_by"
      )
      .eq("id", id)
      .single();

  if (!house) {
    redirect("/dashboard");
  }

  // =========================================
  // EXPENSE
  // =========================================

  const { data: expense } =
    await supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        split_method,
        expense_date,
        notes,
        receipt_url,
        created_by
        `
      )
      .eq("id", expenseId)
      .eq("house_id", id)
      .single();

  if (!expense) {
    redirect(
      `/house/${id}/expenses`
    );
  }

  // =========================================
  // PERMISSION
  // =========================================

  const canEdit =
    house.created_by === user.id ||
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
  // CURRENT SPLITS
  // =========================================

  const { data: splitsData } =
    await supabase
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
      );

  const splits =
    splitsData ?? [];

  // =========================================
  // PRIVATE RECEIPT
  // =========================================

  let receiptSignedUrl:
    | string
    | null = null;

  if (expense.receipt_url) {
    const { data } =
      await supabase.storage
        .from("receipts")
        .createSignedUrl(
          expense.receipt_url,
          60 * 10
        );

    if (data?.signedUrl) {
      receiptSignedUrl =
        data.signedUrl;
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
          href={`/house/${id}/expenses/${expenseId}`}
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
            Edit expense
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Update the expense details, split or receipt.
          </p>
        </header>

        {/* FORM */}

        <EditExpenseForm
  houseId={id}
  expense={expense}
  members={members}
  splits={splits}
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