"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export async function deleteExpense(
  houseId: string,
  expenseId: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error: "You must be logged in.",
    };
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } = await supabase
    .from("houses")
    .select("id, created_by, base_currency")
    .eq("id", houseId)
    .single();

  if (!house) {
    return {
      error: "House not found.",
    };
  }

  const currency = house.base_currency;

  // =========================================
  // EXPENSE
  //
  // Load the details before deletion so they
  // can be preserved in the audit log.
  // =========================================

  const {
    data: expense,
    error: expenseFetchError,
  } = await supabase
    .from("expenses")
    .select(
      `
      id,
      title,
      amount,
      category,
      paid_by,
      split_method,
      expense_date,
      notes,
      receipt_url,
      created_by
      `
    )
    .eq("id", expenseId)
    .eq("house_id", houseId)
    .single();

  if (
    expenseFetchError ||
    !expense
  ) {
    return {
      error: "Expense not found.",
    };
  }

  // =========================================
  // PERMISSION
  //
  // House owner OR expense creator
  // =========================================

  const canDelete =
    house.created_by === user.id ||
    expense.created_by === user.id;

  if (!canDelete) {
    return {
      error:
        "You are not allowed to delete this expense.",
    };
  }

  // =========================================
  // DELETE EXPENSE
  //
  // expense_splits are removed automatically
  // through ON DELETE CASCADE.
  // =========================================

  const { error: deleteError } =
    await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId)
      .eq("house_id", houseId);

  if (deleteError) {
    return {
      error:
        "Could not delete the expense.",
    };
  }

  // =========================================
  // AUDIT LOG
  //
  // Write this AFTER a successful delete,
  // using the expense data we loaded above.
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "delete",
    entityType: "expense",
    entityId: expenseId,
    description: `Deleted expense "${expense.title}" for ${formatMoney(Number(expense.amount), currency)}.`,
    metadata: {
      title: expense.title,
      amount: Number(
        expense.amount
      ),
      category:
        expense.category,
      paidBy:
        expense.paid_by,
      splitMethod:
        expense.split_method,
      expenseDate:
        expense.expense_date,
      notes:
        expense.notes,
      hadReceipt:
        Boolean(
          expense.receipt_url
        ),
      originalCreatedBy:
        expense.created_by,
    },
  });

  // =========================================
  // DELETE RECEIPT
  // =========================================

  if (expense.receipt_url) {
    const {
      error: receiptDeleteError,
    } =
      await supabase.storage
        .from("receipts")
        .remove([
          expense.receipt_url,
        ]);

    if (receiptDeleteError) {
      console.error(
        "Expense deleted, but receipt cleanup failed:",
        receiptDeleteError.message
      );
    }
  }

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/expenses`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );

  revalidatePath(
    `/house/${houseId}/insights`
  );

  return {
    error: null,
  };
}