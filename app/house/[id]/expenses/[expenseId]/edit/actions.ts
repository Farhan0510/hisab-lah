"use server";

import {
  createClient,
} from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import {
  convertExpenseToBase,
  parseExpenseCurrency,
} from "@/lib/expense-currency";

import {
  revalidatePath,
} from "next/cache";

import {
  redirect,
} from "next/navigation";

import {
  writeAuditLog,
} from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";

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
  splitCents: Record<
    string,
    number
  >;
};

export async function updateExpense(
  houseId: string,
  expenseId: string,
  previousState: EditExpenseState,
  formData: FormData
): Promise<EditExpenseState> {
  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // FORM DATA
  // =========================================

  const title =
    (
      formData.get(
        "title"
      ) as string
    )?.trim();

  const amount =
    Number(
      formData.get(
        "amount"
      )
    );

  const category =
    formData.get(
      "category"
    ) as string;

  const paidBy =
    formData.get(
      "paidBy"
    ) as string;

  const expenseDate =
    formData.get(
      "expenseDate"
    ) as string;

  const notes =
    (
      formData.get(
        "notes"
      ) as string
    )?.trim() ||
    null;

    const balanceGroup =
  String(
    formData.get(
      "balanceGroup"
    ) || ""
  ).trim();

  const newReceiptFile =
    formData.get(
      "receipt"
    ) as File | null;

  const removeReceipt =
    formData.get(
      "removeReceipt"
    ) === "yes";

  const isItemized =
    formData.get(
      "isItemized"
    ) === "true";

    const itemizedAdjustment =
  Number(
    formData.get(
      "itemizedAdjustment"
    ) ?? 0
  );

if (
  !Number.isFinite(
    itemizedAdjustment
  ) ||
  itemizedAdjustment < -1 ||
  itemizedAdjustment > 1
) {
  return {
    error:
      "Receipt adjustment must be between -1.00 and 1.00.",
  };
}

  const rawItemizedData =
    (
      formData.get(
        "itemizedData"
      ) as string | null
    )?.trim() ||
    null;

  // =========================================
  // ITEMIZED FORM DATA
  // =========================================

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
        JSON.parse(
          rawItemizedData
        );

      if (
        !Array.isArray(
          parsed
        )
      ) {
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

  // =========================================
  // PARTICIPANTS
  // =========================================

  const rawParticipantIds =
    formData
      .getAll(
        "participants"
      )
      .map(String);

  let participantIds =
    Array.from(
      new Set(
        rawParticipantIds
      )
    );

  if (isItemized) {
    participantIds =
      Array.from(
        new Set(
          itemizedItems.flatMap(
            (item) =>
              Array.isArray(
                item.memberIds
              )
                ? item.memberIds.map(
                    String
                  )
                : []
          )
        )
      );
  }

  // =========================================
  // BASIC VALIDATION
  // =========================================

  if (
    !title ||
    !Number.isFinite(
      amount
    ) ||
    amount <= 0 ||
    !paidBy ||
    !expenseDate ||
    participantIds.length ===
      0
  ) {
    return {
      error:
        "Please complete all required fields.",
    };
  }

  if (
  ![
    "big_bill",
    "daily",
  ].includes(
    balanceGroup
  )
) {
  return {
    error:
      "Choose a valid balance type.",
  };
}

  // =========================================
  // HOUSE
  // =========================================

  const {
    data: house,
    error: houseError,
  } =
    await supabase
      .from("houses")
      .select(
        "id, created_by, base_currency"
      )
      .eq(
        "id",
        houseId
      )
      .single();

  if (
    houseError ||
    !house
  ) {
    return {
      error:
        "House not found.",
    };
  }

  const baseCurrency = house.base_currency;

  const currencyInput =
    parseExpenseCurrency(
      formData,
      baseCurrency
    );

  if (!currencyInput.ok) {
    return {
      error: currencyInput.error,
    };
  }

  // Entered currency: validation messages use it.
  const currency =
    currencyInput.currency;

  const fxRate =
    currencyInput.fxRate;

  const isForeign =
    currency !== baseCurrency;

  // =========================================
  // EXISTING EXPENSE
  // =========================================

  const {
    data:
      existingExpense,
    error:
      existingExpenseError,
  } =
    await supabase
      .from(
        "expenses"
      )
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
        is_itemized,
        itemized_adjustment,
        balance_group,
        original_currency,
        original_amount,
        fx_rate
        `
      )
      .eq(
        "id",
        expenseId
      )
      .eq(
        "house_id",
        houseId
      )
      .single();

  if (
    existingExpenseError ||
    !existingExpense
  ) {
    return {
      error:
        "Expense not found.",
    };
  }

  // =========================================
  // EDIT PERMISSION
  // =========================================

  const canEdit =
    house.created_by ===
      user.id ||
    existingExpense.created_by ===
      user.id;

  if (!canEdit) {
    return {
      error:
        "You are not allowed to edit this expense.",
    };
  }

  // =========================================
  // VERIFY PAYER
  // =========================================

  const {
    data: payer,
    error: payerError,
  } =
    await supabase
      .from(
        "house_members"
      )
      .select("id")
      .eq(
        "id",
        paidBy
      )
      .eq(
        "house_id",
        houseId
      )
      .single();

  if (
    payerError ||
    !payer
  ) {
    return {
      error:
        "Invalid payer.",
    };
  }

  // =========================================
  // VERIFY PARTICIPANTS
  // =========================================

  const {
    data:
      validMembers,
    error:
      memberError,
  } =
    await supabase
      .from(
        "house_members"
      )
      .select("id")
      .eq(
        "house_id",
        houseId
      )
      .in(
        "id",
        participantIds
      );

  if (memberError) {
    return {
      error:
        "Could not verify the selected roommates.",
    };
  }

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
  // MONEY
  //
  // Work using integer cents so rounding
  // remains predictable.
  // =========================================

  const totalCents =
    Math.round(
      amount * 100
    );

    const adjustmentCents =
  isItemized
    ? Math.round(
        itemizedAdjustment *
          100
      )
    : 0;

  const splitCents:
    Record<
      string,
      number
    > = {};

  const preparedItems:
    PreparedItem[] = [];

  // =========================================
  // ITEMIZED EXPENSE
  // =========================================

  if (isItemized) {
    if (
      itemizedItems.length ===
      0
    ) {
      return {
        error:
          "Add at least one item.",
      };
    }

    let itemGrandTotalCents =
      0;

    for (
      const item
      of itemizedItems
    ) {
      const name =
        String(
          item.name ||
            ""
        ).trim();

      const quantity =
        Number(
          item.quantity
        );

      const itemAmount =
        Number(
          item.totalAmount
        );

      const memberIds =
        Array.from(
          new Set(
            Array.isArray(
              item.memberIds
            )
              ? item.memberIds.map(
                  String
                )
              : []
          )
        );

      if (
        !name ||
        name.length >
          120
      ) {
        return {
          error:
            "Every item needs a valid name.",
        };
      }

      if (
        !Number.isFinite(
          quantity
        ) ||
        quantity <= 0
      ) {
        return {
          error:
            `Enter a valid quantity for "${name}".`,
        };
      }

      if (
        !Number.isFinite(
          itemAmount
        ) ||
        itemAmount < 0
      ) {
        return {
          error:
            `Enter a valid amount for "${name}".`,
        };
      }

      if (
        memberIds.length ===
        0
      ) {
        return {
          error:
            `Choose at least one roommate for "${name}".`,
        };
      }

      /*
       * Verify every member assigned to this
       * item belongs to this house.
       *
       * participantIds were derived from all
       * item member IDs and already checked
       * above.
       */

      const itemTotalCents =
        Math.round(
          itemAmount *
            100
        );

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
        Record<
          string,
          number
        > = {};

      memberIds.forEach(
        (
          memberId,
          index
        ) => {
          const cents =
            baseCents +
            (
              index <
              remainder
                ? 1
                : 0
            );

          itemSplitCents[
            memberId
          ] =
            cents;

          splitCents[
            memberId
          ] =
            (
              splitCents[
                memberId
              ] ||
              0
            ) +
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

    const expectedTotalCents =
      itemGrandTotalCents +
      adjustmentCents;

    if (
      expectedTotalCents !==
      totalCents
    ) {
      return {
        error:
          `Items total ${formatMoney(itemGrandTotalCents / 100, currency)} plus adjustment ${(
            adjustmentCents /
            100
          ).toFixed(
            2
          )} does not equal expense total ${formatMoney(totalCents / 100, currency)}.`,
      };
    }

    // =========================================
    // DISTRIBUTE RECEIPT ADJUSTMENT
    // =========================================

    if (
      adjustmentCents !== 0
    ) {
      const adjustmentMembers =
        participantIds;

      if (
        adjustmentMembers.length ===
        0
      ) {
        return {
          error:
            "Could not distribute the receipt adjustment.",
        };
      }

      const sign =
        adjustmentCents > 0
          ? 1
          : -1;

      const absoluteCents =
        Math.abs(
          adjustmentCents
        );

      const baseCents =
        Math.floor(
          absoluteCents /
            adjustmentMembers.length
        );

      const remainder =
        absoluteCents %
        adjustmentMembers.length;

      adjustmentMembers.forEach(
        (
          memberId,
          index
        ) => {
          const change =
            sign *
            (
              baseCents +
              (
                index <
                remainder
                  ? 1
                  : 0
              )
            );

          splitCents[
            memberId
          ] =
            (
              splitCents[
                memberId
              ] || 0
            ) +
            change;
        }
      );

      const hasNegativeSplit =
        adjustmentMembers.some(
          (memberId) =>
            (
              splitCents[
                memberId
              ] || 0
            ) < 0
        );

      if (
        hasNegativeSplit
      ) {
        return {
          error:
            "Receipt adjustment would make a roommate share negative.",
        };
      }
    }
  }

  // =========================================
  // NORMAL EXPENSE
  //
  // The edit form submits the final exact
  // amount for each selected participant.
  // =========================================

  else {
    let assignedCents =
      0;

    for (
      const memberId
      of participantIds
    ) {
      const rawValue =
        formData.get(
          `split_${memberId}`
        );

      const value =
        Number(
          rawValue
        );

      if (
        rawValue === null ||
        rawValue === "" ||
        !Number.isFinite(
          value
        ) ||
        value < 0
      ) {
        return {
          error:
            "Every selected roommate needs a valid split amount.",
        };
      }

      const cents =
        Math.round(
          value *
            100
        );

      splitCents[
        memberId
      ] =
        cents;

      assignedCents +=
        cents;
    }

    if (
      assignedCents !==
      totalCents
    ) {
      return {
        error:
          `Split currently totals ${formatMoney(assignedCents / 100, currency)}. It must equal ${formatMoney(totalCents / 100, currency)}.`,
      };
    }
  }

  // =========================================
  // FINAL SPLIT SAFETY
  // =========================================

  const finalSplitTotal =
    Object.values(
      splitCents
    ).reduce(
      (
        sum,
        cents
      ) =>
        sum +
        cents,
      0
    );

  if (
    finalSplitTotal !==
    totalCents
  ) {
    return {
      error:
        "The calculated split does not match the expense total.",
    };
  }

  // =========================================
  // CONVERT TO HOUSE CURRENCY
  //
  // Validation above ran in the entered
  // currency. The rate comes from the form
  // (pre-filled with the stored rate), so an
  // unchanged expense is never re-rated.
  // =========================================

  const converted =
    convertExpenseToBase({
      foreign: isForeign,
      fxRate,
      totalCents,
      adjustmentCents,
      memberIds: participantIds,
      splitCents,
      items: isItemized
        ? preparedItems.map(
            (item) => ({
              totalCents:
                item.totalCents,
              splitCents:
                item.splitCents,
            })
          )
        : [],
    });

  if (!converted.ok) {
    return {
      error: converted.error,
    };
  }

  const baseTotalCents =
    converted.baseTotalCents;

  const baseSplitCents =
    converted.baseSplitCents;

  // =========================================
  // RECEIPT
  // =========================================

  let finalReceiptPath =
    existingExpense
      .receipt_url;

  let newUploadedReceiptPath:
    | string
    | null = null;

  if (
    newReceiptFile &&
    newReceiptFile.size >
      0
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
      10 *
      1024 *
      1024;

    if (
      newReceiptFile.size >
      maxSize
    ) {
      return {
        error:
          "Receipt image must be smaller than 10 MB.",
      };
    }

    const uploadLimit =
      await consumeRateLimit(
        supabase,
        "upload"
      );

    if (!uploadLimit.allowed) {
      return {
        error:
          uploadLimit.message,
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

    const {
      error:
        uploadError,
    } =
      await supabase.storage
        .from(
          "receipts"
        )
        .upload(
          newUploadedReceiptPath,
          newReceiptFile,
          {
            cacheControl:
              "3600",

            upsert:
              false,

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
    finalReceiptPath =
      null;
  }

  // =========================================
  // PREPARE RPC SPLITS
  // =========================================

  const rpcSplitRows =
    participantIds.map(
      (
        memberId
      ) => ({
        member_id:
          memberId,

        amount_owed:
          baseSplitCents[
            memberId
          ] /
          100,
      })
    );

  // =========================================
  // PREPARE RPC ITEMS
  // =========================================

  const rpcItemRows =
    isItemized
      ? preparedItems.map(
          (
            item,
            index
          ) => ({
            name:
              item.name,

            quantity:
              item.quantity,

            total_amount:
              converted
                .baseItems[index]
                .totalCents /
              100,

            original_total_amount:
              item.totalCents /
              100,

            sort_order:
              index,

            splits:
              item.memberIds.map(
                (
                  memberId
                ) => ({
                  member_id:
                    memberId,

                  amount_owed:
                    (converted
                      .baseItems[index]
                      .splitCents[
                      memberId
                    ] ?? 0) /
                    100,
                })
              ),
          })
        )
      : [];

  // =========================================
  // ATOMIC DATABASE UPDATE
  //
  // The Postgres RPC performs:
  //
  // 1. expense UPDATE
  // 2. expense_splits replacement
  // 3. expense_items replacement
  // 4. expense_item_splits replacement
  //
  // If any operation fails, PostgreSQL rolls
  // the entire RPC transaction back.
  // =========================================

  const {
    error:
      replaceError,
  } =
    await supabase.rpc(
      "replace_expense_structure",
      {
        p_expense_id:
          expenseId,

        p_house_id:
          houseId,

        p_title:
          title,

        p_amount:
          baseTotalCents /
          100,

        p_original_currency:
          currency,

        p_original_amount:
          totalCents /
          100,

        p_fx_rate:
          fxRate,

        p_category:
          category,

        p_paid_by:
          paidBy,

        p_is_itemized:
          isItemized,

        p_itemized_adjustment:
          isItemized
            ? adjustmentCents /
                100
            : 0,

        p_expense_date:
          expenseDate,

        p_notes:
          notes,

        p_receipt_url:
          finalReceiptPath,

          p_balance_group:
  balanceGroup,

        p_split_rows:
          rpcSplitRows,

        p_item_rows:
          rpcItemRows,
      }
    );

  if (replaceError) {
    console.error(
      "Atomic expense update failed:",
      replaceError
    );

    /*
     * Storage is outside the Postgres
     * transaction, so remove a newly
     * uploaded receipt if the DB update
     * failed.
     */

    if (
      newUploadedReceiptPath
    ) {
      await supabase.storage
        .from(
          "receipts"
        )
        .remove([
          newUploadedReceiptPath,
        ]);
    }

    return {
      error:
        replaceError.message ||
        "Could not update the expense.",
    };
  }

  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,

    houseId,

    userId:
      user.id,

    action:
      "update",

    entityType:
      "expense",

    entityId:
      expenseId,

    description:
      `Updated expense "${title}" from ${formatMoney(Number(existingExpense.original_amount ?? existingExpense.amount), existingExpense.original_currency ?? baseCurrency)} to ${formatMoney(totalCents / 100, currency)}${
        isForeign
          ? ` (${formatMoney(baseTotalCents / 100, baseCurrency)} at rate ${fxRate})`
          : ""
      }.`,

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

          balanceGroup:
  existingExpense.balance_group,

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

        itemizedAdjustment:
          Number(
            existingExpense.itemized_adjustment
          ) || 0,
      },

      after: {
        title,

        amount:
          totalCents /
          100,

        category,

        balanceGroup,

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

        itemizedAdjustment:
          isItemized
            ? adjustmentCents /
                100
            : 0,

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
  // REMOVE OLD RECEIPT
  //
  // Only do this AFTER the database RPC has
  // completed successfully.
  // =========================================

  const oldReceiptPath =
    existingExpense
      .receipt_url;

  const receiptWasReplaced =
    Boolean(
      newUploadedReceiptPath &&
        oldReceiptPath &&
        newUploadedReceiptPath !==
          oldReceiptPath
    );

  const receiptWasRemoved =
    Boolean(
      removeReceipt &&
        !newUploadedReceiptPath &&
        oldReceiptPath
    );

  if (
    (
      receiptWasReplaced ||
      receiptWasRemoved
    ) &&
    oldReceiptPath
  ) {
    const {
      error:
        oldReceiptDeleteError,
    } =
      await supabase.storage
        .from(
          "receipts"
        )
        .remove([
          oldReceiptPath,
        ]);

    /*
     * The expense itself was successfully
     * updated already, so a failed storage
     * cleanup should not make the user retry
     * and accidentally repeat the operation.
     */

    if (
      oldReceiptDeleteError
    ) {
      console.error(
        "Could not remove old receipt:",
        oldReceiptDeleteError
      );
    }
  }

  // =========================================
  // CACHE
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

  // =========================================
  // SUCCESS
  // =========================================

  redirect(
    `/house/${houseId}/expenses/${expenseId}`
  );
}