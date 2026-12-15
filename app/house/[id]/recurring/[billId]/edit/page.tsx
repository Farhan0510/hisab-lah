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
    { data: membersData },
    {
      data: customCategoriesData,
    },
    { data: bill },
    {
      data: splitRowsData,
    },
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

    supabase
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
      .single(),

    supabase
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
      ),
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
  // MEMBERS + CURRENT MEMBER
  // =========================================

  const members =
    membersData ?? [];

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember =
    members.find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

  // =========================================
  // BILL
  // =========================================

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
          currency={house.base_currency}
          houseId={id}
          billId={billId}
          members={members}
          customCategories={
            customCategories
          }
          bill={{
            currency:
              bill.currency,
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