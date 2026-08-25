import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import RecurringBillEditForm from "./recurring-bill-edit-form";
import BottomNav from "../../../bottom-nav";

export default async function EditRecurringBillPage({
  params,
}: {
  params: Promise<{
    id: string;
    billId: string;
  }>;
}) {
  const { id, billId } = await params;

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
  // CURRENT MEMBER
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
  // MEMBERS
  // =========================================

  const { data: membersData } =
    await supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id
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
  // BILL
  // =========================================

  const { data: bill } =
    await supabase
      .from("recurring_bills")
      .select(
        `
        id,
        house_id,
        title,
        category,
        amount,
        paid_by,
        frequency,
        next_due_date,
        notes,
        is_active,
        split_method,
        created_by
        `
      )
      .eq("id", billId)
      .eq("house_id", id)
      .single();

  if (!bill) {
    redirect(
      `/house/${id}/recurring`
    );
  }

  const canManage =
    house.created_by === user.id ||
    bill.created_by === user.id;

  if (!canManage) {
    redirect(
      `/house/${id}/recurring/${billId}`
    );
  }

  // =========================================
  // SPLITS
  // =========================================

  const {
    data: splitRowsData,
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
      billId
    );

  const splitRows =
    splitRowsData ?? [];

  const participantIds =
    splitRows.map(
      (row) => row.member_id
    );

  const splitValues: Record<
    string,
    string
  > = {};

  for (const row of splitRows) {
    if (
      row.split_value !== null &&
      row.split_value !== undefined
    ) {
      splitValues[
        row.member_id
      ] = String(
        row.split_value
      );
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
          href={`/house/${id}/recurring/${billId}`}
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
            Manage recurring bill
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Update the amount, schedule, payer or split.
          </p>
        </header>

        {/* FORM */}

        <RecurringBillEditForm
          houseId={id}
          billId={billId}
          members={members}
          customCategories={
            customCategories
          }
          bill={{
            title:
              bill.title,
            category:
              bill.category,
            amount: String(
              bill.amount
            ),
            paidBy:
              bill.paid_by,
            frequency:
              bill.frequency,
            nextDueDate:
              bill.next_due_date,
            notes:
              bill.notes || "",
            isActive:
              bill.is_active,
            splitMethod:
              bill.split_method,
            participantIds,
            splitValues,
          }}
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}