"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export type EditExpenseState = {
  error: string | null;
};

type ItemizedExpenseInput = {
  name: string;
  quantity: number;
  totalAmount: number;
  memberIds: string[];
};

type PreparedItem = {
  name: string;
  quantity: number;
  totalCents: number;
  memberIds: string[];
  splitCents: Record<string, number>;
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

  // =========================================
  // FORM DATA
  // =========================================

  const title =
    (formData.get("title") as string)?.trim();

  const amount = Number(
    formData.get("amount")
  );

  const category =
    formData.get("category") as string;

  const paidBy =
    formData.get("paidBy") as string;

  const expenseDate =
    formData.get("expenseDate") as string;

  const notes =
    (formData.get("notes") as string)?.trim() ||
    null;

  const newReceiptFile =
    formData.get("receipt") as File | null;

  const removeReceipt =
    formData.get("removeReceipt") === "yes";

  const isItemized =
    formData.get("isItemized") === "true";

  const rawItemizedData =
    (
      formData.get(
        "itemizedData"
      ) as string | null
    )?.trim() || null;

  let itemizedItems:
    ItemizedExpenseInput[] = [];

  if (isItemized) {
    if (!rawItemizedData) {
      return {
        error:
          "Add at least one item to the itemized expense.",
      };
    }

    try {
      const parsed =
        JSON.parse(rawItemizedData);

      if (!Array.isArray(parsed)) {
        throw new Error();
      }

      itemizedItems =
        parsed;
    } catch {
      return {
        error:
          "The itemized expense data is invalid.",
      };
    }
  }

  const rawParticipantIds =
    formData
      .getAll("participants")
      .map(String);

  let participantIds =
    Array.from(
      new Set(rawParticipantIds)
    );

  if (isItemized) {
    participantIds =
      Array.from(
        new Set(
          itemizedItems.flatMap(
            (item) =>
              Array.isArray(item.memberIds)
                ? item.memberIds.map(String)
                : []
          )
        )
      );
  }

  if (
    !title ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !paidBy ||
    !expenseDate ||
    participantIds.length === 0
  ) {
    return {
      error:
        "Please complete all required fields.",
    };
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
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

  const {
    data: existingExpense,
  } = await supabase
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
      created_by,
      is_itemized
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

  const canEdit =
    house.created_by === user.id ||
    existingExpense.created_by === user.id;

  if (!canEdit) {
    return {
      error:
        "You are not allowed to edit this expense.",
    };
  }

  // Keep a backup of the existing aggregate split so
  // we can restore it if the replacement insert fails.
  const {
    data: oldSplitsData,
  } = await supabase
    .from("expense_splits")
    .select(
      `
      member_id,
      amount_owed
      `
    )
    .eq("expense_id", expenseId);

  const oldSplits =
    oldSplitsData ?? [];

  // =========================================
  // VERIFY PAYER
  // =========================================

  const { data: payer } =
    await supabase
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

  const { data: validMembers } =
    await supabase
      .from("house_members")
      .select("id")
      .eq("house_id", houseId)
      .in("id", participantIds);

  if (
    !validMembers ||
    validMembers.length !==
      participantIds.length
  ) {
    return {
      error:
        "One or more selected roommates are invalid.",
    };
  }

  // =========================================
  // BUILD FINAL SPLIT
  // =========================================

  const totalCents =
    Math.round(amount * 100);

  const splitCents:
    Record<string, number> = {};

  const preparedItems:
    PreparedItem[] = [];

  if (isItemized) {
    if (itemizedItems.length === 0) {
      return {
        error:
          "Add at least one item.",
      };
    }

    let itemGrandTotalCents = 0;

    for (const item of itemizedItems) {
      const name =
        String(item.name || "").trim();

      const quantity =
        Number(item.quantity);

      const itemAmount =
        Number(item.totalAmount);

      const memberIds =
        Array.from(
          new Set(
            Array.isArray(item.memberIds)
              ? item.memberIds.map(String)
              : []
          )
        );

      if (
        !name ||
        name.length > 120
      ) {
        return {
          error:
            "Every item needs a valid name.",
        };
      }

      if (
        !Number.isFinite(quantity) ||
        quantity <= 0
      ) {
        return {
          error:
            `Enter a valid quantity for "${name}".`,
        };
      }

      if (
        !Number.isFinite(itemAmount) ||
        itemAmount < 0
      ) {
        return {
          error:
            `Enter a valid amount for "${name}".`,
        };
      }

      if (memberIds.length === 0) {
        return {
          error:
            `Choose at least one roommate for "${name}".`,
        };
      }

      const itemTotalCents =
        Math.round(itemAmount * 100);

      itemGrandTotalCents +=
        itemTotalCents;

      const baseCents =
        Math.floor(
          itemTotalCents /
            memberIds.length
        );

      const remainder =
        itemTotalCents %
        memberIds.length;

      const itemSplitCents:
        Record<string, number> = {};

      memberIds.forEach(
        (memberId, index) => {
          const cents =
            baseCents +
            (index < remainder
              ? 1
              : 0);

          itemSplitCents[
            memberId
          ] = cents;

          splitCents[
            memberId
          ] =
            (splitCents[
              memberId
            ] || 0) +
            cents;
        }
      );

      preparedItems.push({
        name,
        quantity,
        totalCents:
          itemTotalCents,
        memberIds,
        splitCents:
          itemSplitCents,
      });
    }

    if (
      itemGrandTotalCents !==
      totalCents
    ) {
      return {
        error:
          `Items total RM ${(
            itemGrandTotalCents / 100
          ).toFixed(
            2
          )}, but the expense total is RM ${(
            totalCents / 100
          ).toFixed(2)}.`,
      };
    }
  } else {
    let assignedCents = 0;

    for (const memberId of participantIds) {
      const rawValue =
        formData.get(
          `split_${memberId}`
        );

      const value =
        Number(rawValue);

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

      const cents =
        Math.round(value * 100);

      splitCents[
        memberId
      ] = cents;

      assignedCents += cents;
    }

    if (
      assignedCents !== totalCents
    ) {
      return {
        error:
          `Split currently totals RM ${(
            assignedCents / 100
          ).toFixed(
            2
          )}. It must equal RM ${(
            totalCents / 100
          ).toFixed(2)}.`,
      };
    }
  }

  const finalSplitTotal =
    Object.values(
      splitCents
    ).reduce(
      (sum, cents) =>
        sum + cents,
      0
    );

  if (
    finalSplitTotal !== totalCents
  ) {
    return {
      error:
        "The calculated split does not match the expense total.",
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
            cacheControl:
              "3600",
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
  // PREPARE NEW ITEM DATA
  // =========================================

  let newItemIds:
    string[] = [];

  let createdItemRows:
    {
      id: string;
      sort_order: number;
    }[] = [];

  if (isItemized) {
    const itemRows =
      preparedItems.map(
        (item, index) => ({
          expense_id:
            expenseId,
          name:
            item.name,
          quantity:
            item.quantity,
          total_amount:
            item.totalCents / 100,
          sort_order:
            index,
        })
      );

    const {
      data,
      error,
    } = await supabase
      .from("expense_items")
      .insert(itemRows)
      .select(
        `
        id,
        sort_order
        `
      );

    if (
      error ||
      !data ||
      data.length !==
        preparedItems.length
    ) {
      if (newUploadedReceiptPath) {
        await supabase.storage
          .from("receipts")
          .remove([
            newUploadedReceiptPath,
          ]);
      }

      return {
        error:
          "Could not prepare the updated item list.",
      };
    }

    createdItemRows = data;
    newItemIds =
      data.map(
        (item) => item.id
      );

    const itemIdByOrder =
      new Map(
        data.map(
          (item) => [
            item.sort_order,
            item.id,
          ]
        )
      );

    const itemSplitRows:
      {
        item_id: string;
        member_id: string;
        amount_owed: number;
      }[] = [];

    preparedItems.forEach(
      (item, index) => {
        const itemId =
          itemIdByOrder.get(
            index
          );

        if (!itemId) {
          return;
        }

        for (
          const memberId of
            item.memberIds
        ) {
          itemSplitRows.push({
            item_id:
              itemId,
            member_id:
              memberId,
            amount_owed:
              item.splitCents[
                memberId
              ] / 100,
          });
        }
      }
    );

    const {
      error:
        itemSplitInsertError,
    } = await supabase
      .from(
        "expense_item_splits"
      )
      .insert(itemSplitRows);

    if (itemSplitInsertError) {
      await supabase
        .from("expense_items")
        .delete()
        .in(
          "id",
          newItemIds
        );

      if (newUploadedReceiptPath) {
        await supabase.storage
          .from("receipts")
          .remove([
            newUploadedReceiptPath,
          ]);
      }

      return {
        error:
          "Could not prepare the updated item assignments.",
      };
    }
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
        paid_by:
          paidBy,
        split_method:
          isItemized
            ? "exact"
            : "exact",
        is_itemized:
          isItemized,
        expense_date:
          expenseDate,
        notes,
        receipt_url:
          finalReceiptPath,
      })
      .eq("id", expenseId)
      .eq("house_id", houseId);

  if (updateError) {
    if (newItemIds.length > 0) {
      await supabase
        .from("expense_items")
        .delete()
        .in(
          "id",
          newItemIds
        );
    }

    if (newUploadedReceiptPath) {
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
  // REPLACE AGGREGATE SPLITS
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
    error:
      insertSplitError,
  } = await supabase
    .from("expense_splits")
    .insert(splitRows);

  if (insertSplitError) {
    if (oldSplits.length > 0) {
      await supabase
        .from("expense_splits")
        .insert(
          oldSplits.map(
            (split) => ({
              expense_id:
                expenseId,
              member_id:
                split.member_id,
              amount_owed:
                split.amount_owed,
            })
          )
        );
    }

    return {
      error:
        "Expense details were updated, but the new split could not be saved.",
    };
  }

  // =========================================
  // REMOVE OLD ITEM DATA
  // =========================================

  if (isItemized) {
    if (newItemIds.length > 0) {
      await supabase
        .from("expense_items")
        .delete()
        .eq(
          "expense_id",
          expenseId
        )
        .not(
          "id",
          "in",
          `(${newItemIds.join(",")})`
        );
    }
  } else {
    await supabase
      .from("expense_items")
      .delete()
      .eq(
        "expense_id",
        expenseId
      );
  }

  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "update",
    entityType:
      "expense",
    entityId:
      expenseId,
    description:
      `Updated expense "${title}" from RM ${Number(
        existingExpense.amount
      ).toFixed(
        2
      )} to RM ${(
        totalCents / 100
      ).toFixed(2)}.`,
    metadata: {
      before: {
        title:
          existingExpense.title,
        amount:
          Number(
            existingExpense.amount
          ),
        category:
          existingExpense.category,
        paidBy:
          existingExpense.paid_by,
        expenseDate:
          existingExpense.expense_date,
        notes:
          existingExpense.notes,
        receiptUrl:
          existingExpense.receipt_url,
        isItemized:
          Boolean(
            existingExpense.is_itemized
          ),
      },

      after: {
        title,
        amount:
          totalCents / 100,
        category,
        paidBy,
        expenseDate,
        notes,
        receiptUrl:
          finalReceiptPath,
        splitMethod:
          isItemized
            ? "itemized"
            : "exact",
        isItemized,
        itemCount:
          isItemized
            ? preparedItems.length
            : 0,
        participantCount:
          participantIds.length,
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
    `/house/${houseId}/expenses`
  );

  revalidatePath(
    `/house/${houseId}/expenses/${expenseId}`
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

  redirect(
    `/house/${houseId}/expenses/${expenseId}`
  );
}