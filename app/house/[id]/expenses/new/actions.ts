"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export type ExpenseActionState = {
  error: string | null;
};

type SplitMethod =
  | "equal"
  | "exact"
  | "percentage"
  | "shares";

type RecurringFrequency =
  | "weekly"
  | "monthly"
  | "yearly";

/**
 * Advances a YYYY-MM-DD date without relying on the
 * browser/server local timezone.
 */
function advanceRecurringDate(
  dateString: string,
  frequency: RecurringFrequency
) {
  const [year, month, day] = dateString
    .split("-")
    .map(Number);

  if (!year || !month || !day) {
    return null;
  }

  if (frequency === "weekly") {
    const date = new Date(
      Date.UTC(year, month - 1, day)
    );

    date.setUTCDate(
      date.getUTCDate() + 7
    );

    return date
      .toISOString()
      .slice(0, 10);
  }

  if (frequency === "yearly") {
    const targetYear = year + 1;

    // Handles dates such as 29 February.
    const lastDayOfTargetMonth =
      new Date(
        Date.UTC(
          targetYear,
          month,
          0
        )
      ).getUTCDate();

    const safeDay = Math.min(
      day,
      lastDayOfTargetMonth
    );

    return `${targetYear}-${String(
      month
    ).padStart(2, "0")}-${String(
      safeDay
    ).padStart(2, "0")}`;
  }

  // MONTHLY

  let targetYear = year;
  let targetMonth = month + 1;

  if (targetMonth > 12) {
    targetMonth = 1;
    targetYear += 1;
  }

  const lastDayOfTargetMonth =
    new Date(
      Date.UTC(
        targetYear,
        targetMonth,
        0
      )
    ).getUTCDate();

  const safeDay = Math.min(
    day,
    lastDayOfTargetMonth
  );

  return `${targetYear}-${String(
    targetMonth
  ).padStart(2, "0")}-${String(
    safeDay
  ).padStart(2, "0")}`;
}

export async function createExpense(
  houseId: string,
  previousState: ExpenseActionState,
  formData: FormData
): Promise<ExpenseActionState> {
  const supabase = await createClient();

  // ========================================
  // USER
  // ========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // ========================================
  // FORM DATA
  // ========================================

  const title =
    (
      formData.get("title") as string
    )?.trim();

  const amount = Number(
    formData.get("amount")
  );

  const category =
    formData.get(
      "category"
    ) as string;

  const paidBy =
    formData.get(
      "paidBy"
    ) as string;

  const splitMethod =
    formData.get(
      "splitMethod"
    ) as SplitMethod;

  const expenseDate =
    formData.get(
      "expenseDate"
    ) as string;

  const notes =
    (
      formData.get(
        "notes"
      ) as string
    )?.trim() || null;

  const receiptFile =
    formData.get(
      "receipt"
    ) as File | null;

  const rawParticipantIds =
    formData
      .getAll("participants")
      .map(String);

  // Remove accidental duplicates.
  const participantIds =
    Array.from(
      new Set(
        rawParticipantIds
      )
    );

  const recurringBillId =
    (
      formData.get(
        "recurringBillId"
      ) as string | null
    )?.trim() || null;

  // ========================================
  // BASIC VALIDATION
  // ========================================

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
        "Please complete all required expense fields.",
    };
  }

  if (
    ![
      "equal",
      "exact",
      "percentage",
      "shares",
    ].includes(splitMethod)
  ) {
    return {
      error:
        "Invalid split method.",
    };
  }

  // ========================================
  // VERIFY HOUSE
  // ========================================

  const {
    data: house,
    error: houseError,
  } = await supabase
    .from("houses")
    .select("id")
    .eq("id", houseId)
    .single();

  if (
    houseError ||
    !house
  ) {
    return {
      error:
        "House could not be found.",
    };
  }

  // ========================================
  // VERIFY CURRENT USER MEMBERSHIP
  // ========================================

  const {
    data: currentMember,
    error: membershipError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq(
      "house_id",
      houseId
    )
    .eq(
      "user_id",
      user.id
    )
    .maybeSingle();

  if (
    membershipError ||
    !currentMember
  ) {
    return {
      error:
        "You are not a member of this house.",
    };
  }

  // ========================================
  // OPTIONAL RECURRING BILL
  //
  // If recurringBillId was supplied, verify
  // it really belongs to this house.
  // ========================================

  let recurringBill:
    | {
        id: string;
        frequency: RecurringFrequency;
        next_due_date: string;
      }
    | null = null;

  if (recurringBillId) {
    const {
      data,
      error,
    } = await supabase
      .from(
        "recurring_bills"
      )
      .select(
        `
        id,
        frequency,
        next_due_date
        `
      )
      .eq(
        "id",
        recurringBillId
      )
      .eq(
        "house_id",
        houseId
      )
      .maybeSingle();

    if (
      error ||
      !data
    ) {
      return {
        error:
          "The recurring bill could not be found.",
      };
    }

    if (
      ![
        "weekly",
        "monthly",
        "yearly",
      ].includes(
        data.frequency
      )
    ) {
      return {
        error:
          "The recurring bill has an invalid frequency.",
      };
    }

    recurringBill = {
      id: data.id,
      frequency:
        data.frequency as RecurringFrequency,
      next_due_date:
        data.next_due_date,
    };
  }

  // ========================================
  // VERIFY PAYER
  // ========================================

  const {
    data: payer,
    error: payerError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("id", paidBy)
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
        "The selected payer is not a valid house member.",
    };
  }

  // ========================================
  // VERIFY PARTICIPANTS
  // ========================================

  const {
    data: validMembers,
    error: memberError,
  } = await supabase
    .from("house_members")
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
        "Could not verify the selected participants.",
    };
  }

  if (
    !validMembers ||
    validMembers.length !==
      participantIds.length
  ) {
    return {
      error:
        "One or more selected participants are not valid house members.",
    };
  }

  // ========================================
  // MONEY SETUP
  //
  // Always calculate using integer cents.
  // ========================================

  const totalCents =
    Math.round(
      amount * 100
    );

  const splitCents: Record<
    string,
    number
  > = {};

  // ========================================
  // EQUAL SPLIT
  // ========================================

  if (
    splitMethod === "equal"
  ) {
    const count =
      participantIds.length;

    const baseCents =
      Math.floor(
        totalCents / count
      );

    const remainder =
      totalCents % count;

    participantIds.forEach(
      (
        memberId,
        index
      ) => {
        splitCents[
          memberId
        ] =
          baseCents +
          (index < remainder
            ? 1
            : 0);
      }
    );
  }

  // ========================================
  // EXACT SPLIT
  // ========================================

  else if (
    splitMethod === "exact"
  ) {
    let assignedCents = 0;

    for (
      const memberId of participantIds
    ) {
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
            "Every selected roommate needs a valid exact amount.",
        };
      }

      const cents =
        Math.round(
          value * 100
        );

      splitCents[
        memberId
      ] = cents;

      assignedCents +=
        cents;
    }

    if (
      assignedCents !==
      totalCents
    ) {
      return {
        error: `Exact split currently totals RM ${(
          assignedCents / 100
        ).toFixed(
          2
        )}. It must equal RM ${(
          totalCents / 100
        ).toFixed(2)}.`,
      };
    }
  }

  // ========================================
  // PERCENTAGE SPLIT
  // ========================================

  else if (
    splitMethod ===
    "percentage"
  ) {
    const percentages: {
      memberId: string;
      percentage: number;
    }[] = [];

    for (
      const memberId of participantIds
    ) {
      const rawValue =
        formData.get(
          `split_${memberId}`
        );

      const value =
        Number(rawValue);

      if (
        rawValue === null ||
        rawValue === "" ||
        !Number.isFinite(
          value
        ) ||
        value < 0 ||
        value > 100
      ) {
        return {
          error:
            "Every selected roommate needs a valid percentage between 0 and 100.",
        };
      }

      percentages.push({
        memberId,
        percentage:
          value,
      });
    }

    const percentageTotal =
      percentages.reduce(
        (
          sum,
          item
        ) =>
          sum +
          item.percentage,
        0
      );

    if (
      Math.abs(
        percentageTotal -
          100
      ) > 0.001
    ) {
      return {
        error: `Percentages currently total ${percentageTotal.toFixed(
          2
        )}%. They must equal 100%.`,
      };
    }

    const rawAllocations =
      percentages.map(
        (item) => {
          const rawCents =
            (totalCents *
              item.percentage) /
            100;

          const baseCents =
            Math.floor(
              rawCents
            );

          return {
            memberId:
              item.memberId,
            baseCents,
            fraction:
              rawCents -
              baseCents,
          };
        }
      );

    const assignedCents =
      rawAllocations.reduce(
        (
          sum,
          item
        ) =>
          sum +
          item.baseCents,
        0
      );

    let remainder =
      totalCents -
      assignedCents;

    rawAllocations.sort(
      (a, b) =>
        b.fraction -
        a.fraction
    );

    for (
      const item of rawAllocations
    ) {
      splitCents[
        item.memberId
      ] =
        item.baseCents;
    }

    let index = 0;

    while (
      remainder > 0
    ) {
      const target =
        rawAllocations[
          index %
            rawAllocations.length
        ];

      splitCents[
        target.memberId
      ] += 1;

      remainder--;
      index++;
    }
  }

  // ========================================
  // SHARES SPLIT
  // ========================================

  else if (
    splitMethod === "shares"
  ) {
    const shares: {
      memberId: string;
      shares: number;
    }[] = [];

    for (
      const memberId of participantIds
    ) {
      const rawValue =
        formData.get(
          `split_${memberId}`
        );

      const value =
        Number(rawValue);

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
            "Every selected roommate needs a valid share value.",
        };
      }

      shares.push({
        memberId,
        shares: value,
      });
    }

    const totalShares =
      shares.reduce(
        (
          sum,
          item
        ) =>
          sum +
          item.shares,
        0
      );

    if (
      totalShares <= 0
    ) {
      return {
        error:
          "Total shares must be greater than zero.",
      };
    }

    const rawAllocations =
      shares.map(
        (item) => {
          const rawCents =
            (totalCents *
              item.shares) /
            totalShares;

          const baseCents =
            Math.floor(
              rawCents
            );

          return {
            memberId:
              item.memberId,
            baseCents,
            fraction:
              rawCents -
              baseCents,
          };
        }
      );

    const assignedCents =
      rawAllocations.reduce(
        (
          sum,
          item
        ) =>
          sum +
          item.baseCents,
        0
      );

    let remainder =
      totalCents -
      assignedCents;

    rawAllocations.sort(
      (a, b) =>
        b.fraction -
        a.fraction
    );

    for (
      const item of rawAllocations
    ) {
      splitCents[
        item.memberId
      ] =
        item.baseCents;
    }

    let index = 0;

    while (
      remainder > 0
    ) {
      const target =
        rawAllocations[
          index %
            rawAllocations.length
        ];

      splitCents[
        target.memberId
      ] += 1;

      remainder--;
      index++;
    }
  }

  // ========================================
  // FINAL SPLIT SAFETY CHECK
  // ========================================

  const finalTotalCents =
    Object.values(
      splitCents
    ).reduce(
      (
        sum,
        value
      ) =>
        sum + value,
      0
    );

  if (
    finalTotalCents !==
    totalCents
  ) {
    return {
      error:
        "The calculated split does not match the expense total.",
    };
  }

  // ========================================
  // RECEIPT UPLOAD
  // ========================================

  let receiptPath:
    | string
    | null = null;

  if (
    receiptFile &&
    receiptFile.size > 0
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
        receiptFile.type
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
      receiptFile.size >
      maxSize
    ) {
      return {
        error:
          "Receipt image must be smaller than 10 MB.",
      };
    }

    const extension =
      receiptFile.name
        .split(".")
        .pop()
        ?.toLowerCase() ||
      "jpg";

    const uniqueName =
      crypto.randomUUID();

    receiptPath =
      `${houseId}/${user.id}/${uniqueName}.${extension}`;

    const {
      error:
        uploadError,
    } =
      await supabase.storage
        .from("receipts")
        .upload(
          receiptPath,
          receiptFile,
          {
            cacheControl:
              "3600",
            upsert: false,
            contentType:
              receiptFile.type,
          }
        );

    if (uploadError) {
      return {
        error:
          uploadError.message ||
          "Could not upload receipt.",
      };
    }
  }

  // ========================================
  // CREATE EXPENSE
  // ========================================

  const {
    data: expense,
    error: expenseError,
  } = await supabase
    .from("expenses")
    .insert({
      house_id:
        houseId,

      title,

      category,

      amount:
        totalCents / 100,

      paid_by:
        paidBy,

      split_method:
        splitMethod,

      expense_date:
        expenseDate,

      notes,

      receipt_url:
        receiptPath,

      created_by:
        user.id,
    })
    .select("id")
    .single();

  if (
    expenseError ||
    !expense
  ) {
    if (
      receiptPath
    ) {
      await supabase.storage
        .from("receipts")
        .remove([
          receiptPath,
        ]);
    }

    return {
      error:
        expenseError?.message ||
        "Could not save this expense. Please try again.",
    };
  }

  // ========================================
  // CREATE EXPENSE SPLITS
  // ========================================

  const splitRows =
    participantIds.map(
      (memberId) => ({
        expense_id:
          expense.id,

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
      splitInsertError,
  } = await supabase
    .from(
      "expense_splits"
    )
    .insert(
      splitRows
    );

  if (
    splitInsertError
  ) {
    // Deleting the expense should also delete any
    // split rows because of ON DELETE CASCADE.
    await supabase
      .from("expenses")
      .delete()
      .eq(
        "id",
        expense.id
      );

    if (
      receiptPath
    ) {
      await supabase.storage
        .from("receipts")
        .remove([
          receiptPath,
        ]);
    }

    return {
      error:
        "Could not save the expense split. Please try again.",
    };
  }


  // ========================================
  // AUDIT LOG
  // ========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "create",
    entityType: "expense",
    entityId: expense.id,
    description: `Created expense "${title}" for RM ${(
      totalCents / 100
    ).toFixed(2)}.`,
    metadata: {
      title,
      category,
      amount: totalCents / 100,
      paidBy,
      splitMethod,
      participantCount:
        participantIds.length,
      expenseDate,
      recurringBillId,
    },
  });

  // ========================================
  // ADVANCE RECURRING BILL
  //
  // Only happens AFTER the expense and all
  // split rows have been successfully saved.
  // ========================================

  if (
    recurringBill
  ) {
    const nextDate =
      advanceRecurringDate(
        recurringBill.next_due_date,
        recurringBill.frequency
      );

    if (nextDate) {
      const {
        error:
          recurringUpdateError,
      } = await supabase
        .from(
          "recurring_bills"
        )
        .update({
          next_due_date:
            nextDate,
        })
        .eq(
          "id",
          recurringBill.id
        )
        .eq(
          "house_id",
          houseId
        );

      /**
       * IMPORTANT:
       *
       * The expense is already successfully saved.
       * We do NOT return an error here because that
       * could make the user press Save again and
       * accidentally create a duplicate expense.
       *
       * If RLS blocks this update, it will be visible
       * in the server console and we can fix the
       * recurring_bills UPDATE policy separately.
       */
      if (
        recurringUpdateError
      ) {
        console.error(
          "Could not advance recurring bill:",
          recurringUpdateError
        );
      }
    }
  }

  // ========================================
  // SUCCESS / CACHE
  // ========================================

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
    `/house/${houseId}/recurring`
  );

  if (
    recurringBill
  ) {
    revalidatePath(
      `/house/${houseId}/recurring/${recurringBill.id}`
    );
  }

  redirect(
    `/house/${houseId}`
  );
}