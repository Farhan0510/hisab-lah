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
  const { id, expenseId } =
    await params;

  const supabase =
    await createClient();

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
        is_itemized,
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
  // ITEMIZED DATA
  // =========================================

  type InitialItem = {
    id: string;
    name: string;
    quantity: number | string;
    total_amount: number | string;
    sort_order: number;
    memberIds: string[];
  };

  let initialItems:
    InitialItem[] = [];

  if (expense.is_itemized) {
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
        sort_order
        `
      )
      .eq(
        "expense_id",
        expenseId
      )
      .order("sort_order");

    const items =
      itemsData ?? [];

    const itemIds =
      items.map(
        (item) => item.id
      );

    let itemSplits: {
      item_id: string;
      member_id: string;
    }[] = [];

    if (itemIds.length > 0) {
      const {
        data: itemSplitsData,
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
        itemSplitsData ?? [];
    }

    initialItems =
      items.map(
        (item) => ({
          ...item,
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
  }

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
          houseId={id}
          expense={expense}
          members={members}
          splits={splits}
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