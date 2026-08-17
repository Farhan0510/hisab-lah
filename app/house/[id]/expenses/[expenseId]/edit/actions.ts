"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export type EditExpenseState = {
  error: string | null;
};

export async function updateExpense(
  houseId: string,
  expenseId: string,
  previousState: EditExpenseState,
  formData: FormData
): Promise<EditExpenseState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const title = (formData.get("title") as string)?.trim();
  const amount = Number(formData.get("amount"));
  const category = formData.get("category") as string;
  const paidBy = formData.get("paidBy") as string;
  const expenseDate = formData.get("expenseDate") as string;

  const notes =
    (formData.get("notes") as string)?.trim() || null;

  const participantIds =
    formData.getAll("participants") as string[];

  const newReceiptFile =
    formData.get("receipt") as File | null;

  const removeReceipt =
    formData.get("removeReceipt") === "yes";

  if (
    !title ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !paidBy ||
    !expenseDate ||
    participantIds.length === 0
  ) {
    return {
      error: "Please complete all required fields.",
    };
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } = await supabase
    .from("houses")
    .select("id, created_by")
    .eq("id", houseId)
    .single();

  if (!house) {
    return {
      error: "House not found.",
    };
  }

  // =========================================
  // EXISTING EXPENSE
  // =========================================

  const { data: existingExpense } = await supabase
  .from("expenses")
  .select(
    `
    id,
    title,
    amount,
    category,
    paid_by,
    expense_date,
    notes,
    receipt_url,
    created_by
    `
  )
    .eq("id", expenseId)
    .eq("house_id", houseId)
    .single();

  if (!existingExpense) {
    return {
      error: "Expense not found.",
    };
  }

  // =========================================
  // PERMISSION
  //
  // House owner OR expense creator
  // =========================================

  const canEdit =
    house.created_by === user.id ||
    existingExpense.created_by === user.id;

  if (!canEdit) {
    return {
      error: "You are not allowed to edit this expense.",
    };
  }

  // =========================================
  // VERIFY PAYER
  // =========================================

  const { data: payer } = await supabase
    .from("house_members")
    .select("id")
    .eq("id", paidBy)
    .eq("house_id", houseId)
    .single();

  if (!payer) {
    return {
      error: "Invalid payer.",
    };
  }

  // =========================================
  // VERIFY PARTICIPANTS
  // =========================================

  const { data: validMembers } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .in("id", participantIds);

  if (
    !validMembers ||
    validMembers.length !== participantIds.length
  ) {
    return {
      error: "Invalid participants.",
    };
  }

  // =========================================
  // EXACT RM SPLIT
  // =========================================

  const totalCents = Math.round(amount * 100);

  const splitCents: Record<string, number> = {};

  let assignedCents = 0;

  for (const memberId of participantIds) {
    const rawValue =
      formData.get(`split_${memberId}`);

    const value = Number(rawValue);

    if (
      rawValue === null ||
      rawValue === "" ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      return {
        error:
          "Every selected roommate needs a valid split amount.",
      };
    }

    const cents = Math.round(value * 100);

    splitCents[memberId] = cents;
    assignedCents += cents;
  }

  if (assignedCents !== totalCents) {
    return {
      error: `Split currently totals RM ${(
        assignedCents / 100
      ).toFixed(2)}. It must equal RM ${(
        totalCents / 100
      ).toFixed(2)}.`,
    };
  }

  // =========================================
  // RECEIPT
  // =========================================

  let finalReceiptPath =
    existingExpense.receipt_url;

  let newUploadedReceiptPath:
    | string
    | null = null;

  if (
    newReceiptFile &&
    newReceiptFile.size > 0
  ) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ];

    if (
      !allowedTypes.includes(
        newReceiptFile.type
      )
    ) {
      return {
        error:
          "Receipt must be a JPG, PNG, WEBP, HEIC or HEIF image.",
      };
    }

    const maxSize =
      10 * 1024 * 1024;

    if (
      newReceiptFile.size >
      maxSize
    ) {
      return {
        error:
          "Receipt image must be smaller than 10 MB.",
      };
    }

    const extension =
      newReceiptFile.name
        .split(".")
        .pop()
        ?.toLowerCase() ||
      "jpg";

    newUploadedReceiptPath =
      `${houseId}/${user.id}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } =
      await supabase.storage
        .from("receipts")
        .upload(
          newUploadedReceiptPath,
          newReceiptFile,
          {
            cacheControl: "3600",
            upsert: false,
            contentType:
              newReceiptFile.type,
          }
        );

    if (uploadError) {
      return {
        error:
          uploadError.message ||
          "Could not upload the new receipt.",
      };
    }

    finalReceiptPath =
      newUploadedReceiptPath;
  }

  if (
    removeReceipt &&
    !newUploadedReceiptPath
  ) {
    finalReceiptPath = null;
  }

  // =========================================
  // UPDATE EXPENSE
  // =========================================

  const { error: updateError } =
    await supabase
      .from("expenses")
      .update({
        title,
        amount:
          totalCents / 100,
        category,
        paid_by: paidBy,
        split_method: "exact",
        expense_date:
          expenseDate,
        notes,
        receipt_url:
          finalReceiptPath,
      })
      .eq("id", expenseId)
      .eq("house_id", houseId);

  if (updateError) {
    if (
      newUploadedReceiptPath
    ) {
      await supabase.storage
        .from("receipts")
        .remove([
          newUploadedReceiptPath,
        ]);
    }

    return {
      error:
        "Could not update the expense.",
    };
  }

  // =========================================
  // REPLACE SPLITS
  // =========================================

  const { error: deleteSplitError } =
    await supabase
      .from("expense_splits")
      .delete()
      .eq(
        "expense_id",
        expenseId
      );

  if (deleteSplitError) {
    return {
      error:
        "Could not update the expense splits.",
    };
  }

  const splitRows =
    participantIds.map(
      (memberId) => ({
        expense_id:
          expenseId,
        member_id:
          memberId,
        amount_owed:
          splitCents[
            memberId
          ] / 100,
      })
    );

  const {
    error: insertSplitError,
  } = await supabase
    .from("expense_splits")
    .insert(splitRows);

  if (insertSplitError) {
    return {
      error:
        "Expense details were updated, but the new split could not be saved.",
    };
  }

  // =========================================
// AUDIT LOG
// =========================================

await writeAuditLog({
  supabase,
  houseId,
  userId: user.id,
  action: "update",
  entityType: "expense",
  entityId: expenseId,
  description: `Updated expense "${title}" from RM ${Number(
    existingExpense.amount
  ).toFixed(2)} to RM ${(totalCents / 100).toFixed(2)}.`,
  metadata: {
    before: {
      title: existingExpense.title,
      amount: Number(existingExpense.amount),
      category: existingExpense.category,
      paidBy: existingExpense.paid_by,
      expenseDate: existingExpense.expense_date,
      notes: existingExpense.notes,
      receiptUrl: existingExpense.receipt_url,
    },

    after: {
      title,
      amount: totalCents / 100,
      category,
      paidBy,
      expenseDate,
      notes,
      receiptUrl: finalReceiptPath,
      splitMethod: "exact",
      participantCount: participantIds.length,
    },
  },
});

  // =========================================
  // CLEAN OLD RECEIPT
  // =========================================

  const oldReceiptPath =
    existingExpense.receipt_url;

  const receiptWasReplaced =
    newUploadedReceiptPath &&
    oldReceiptPath &&
    newUploadedReceiptPath !==
      oldReceiptPath;

  const receiptWasRemoved =
    removeReceipt &&
    !newUploadedReceiptPath &&
    oldReceiptPath;

  if (
    receiptWasReplaced ||
    receiptWasRemoved
  ) {
    await supabase.storage
      .from("receipts")
      .remove([
        oldReceiptPath,
      ]);
  }

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/expenses/${expenseId}`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  redirect(
    `/house/${houseId}`
  );
}