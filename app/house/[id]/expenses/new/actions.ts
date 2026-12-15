"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  convertExpenseToBase,
  parseExpenseCurrency,
} from "@/lib/expense-currency";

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

type ItemizedExpenseInput = {
  name: string;
  quantity: number;
  totalAmount: number;
  memberIds: string[];
};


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

  const recurringBillId =
    (
      formData.get(
        "recurringBillId"
      ) as string | null
    )?.trim() || null;

  const requestedBalanceGroup =
    String(
      formData.get(
        "balanceGroup"
      ) || ""
    ).trim();

  const balanceGroup =
    recurringBillId
      ? "big_bill"
      : requestedBalanceGroup;

  // ========================================
  // ITEMIZED FORM DATA
  // ========================================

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
        JSON.parse(
          rawItemizedData
        );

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

  // ========================================
  // PARTICIPANTS
  // ========================================

  const rawParticipantIds =
    formData
      .getAll("participants")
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
    !isItemized &&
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
        "Choose whether this is a big bill or daily spend.",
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
    .select("id, base_currency")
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

  // Entered currency: all validation messages use it.
  const currency =
    currencyInput.currency;

  const fxRate =
    currencyInput.fxRate;

  const isForeign =
    currency !== baseCurrency;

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

  const adjustmentCents =
    isItemized
      ? Math.round(
        itemizedAdjustment *
        100
      )
      : 0;

  const splitCents: Record<
    string,
    number
  > = {};


  // ========================================
  // ITEMIZED EXPENSE
  // ========================================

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

  const preparedItems:
    PreparedItem[] = [];

  if (isItemized) {
    if (
      itemizedItems.length === 0
    ) {
      return {
        error:
          "Add at least one item.",
      };
    }

    let itemGrandTotalCents =
      0;

    for (
      const item of itemizedItems
    ) {
      const name =
        String(
          item.name || ""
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
        name.length > 120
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
          error: `Enter a valid quantity for "${name}".`,
        };
      }

      if (
        !Number.isFinite(
          itemAmount
        ) ||
        itemAmount < 0
      ) {
        return {
          error: `Enter a valid amount for "${name}".`,
        };
      }

      if (
        memberIds.length ===
        0
      ) {
        return {
          error: `Choose at least one roommate for "${name}".`,
        };
      }

      const itemTotalCents =
        Math.round(
          itemAmount * 100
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

    const expectedTotalCents =
      itemGrandTotalCents +
      adjustmentCents;

    if (
      expectedTotalCents !==
      totalCents
    ) {
      return {
        error: `Items total ${formatMoney(itemGrandTotalCents / 100, currency)} plus adjustment ${(
          adjustmentCents / 100
        ).toFixed(
          2
        )} does not equal expense total ${formatMoney(totalCents / 100, currency)}.`,
      };
    }

    // ========================================
    // DISTRIBUTE RECEIPT ADJUSTMENT
    //
    // Receipt-level rounding belongs to the
    // whole itemized purchase, so distribute
    // it across all itemized participants.
    // ========================================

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

      if (hasNegativeSplit) {
        return {
          error:
            "Receipt adjustment would make a roommate share negative.",
        };
      }
    }
  }
  // ========================================
  // EQUAL SPLIT
  // ========================================

  if (
    !isItemized &&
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
    !isItemized &&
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
        error: `Exact split currently totals ${formatMoney(assignedCents / 100, currency)}. It must equal ${formatMoney(totalCents / 100, currency)}.`,
      };
    }
  }

  // ========================================
  // PERCENTAGE SPLIT
  // ========================================

  else if (
    !isItemized &&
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
    !isItemized &&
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
  // CONVERT TO HOUSE CURRENCY
  //
  // Everything above was validated in the
  // entered currency. Splits, items and the
  // expense amount are stored in base currency
  // and the original values kept alongside.
  // ========================================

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

      balance_group:
        balanceGroup,

      amount:
        baseTotalCents / 100,

      original_currency:
        currency,

      original_amount:
        totalCents / 100,

      fx_rate:
        fxRate,

      paid_by:
        paidBy,

      split_method:
        isItemized
          ? "exact"
          : splitMethod,

      is_itemized:
        isItemized,

      itemized_adjustment:
        isItemized
          ? adjustmentCents /
          100
          : 0,

      expense_date:
        expenseDate,

      notes,

      receipt_url:
        receiptPath,

      recurring_bill_id:
        recurringBillId,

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
  // CREATE ITEMIZED DATA
  // ========================================

  if (isItemized) {
    const itemRows =
      preparedItems.map(
        (
          item,
          index
        ) => ({
          expense_id:
            expense.id,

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
        })
      );

    const {
      data: createdItems,
      error:
      itemInsertError,
    } = await supabase
      .from(
        "expense_items"
      )
      .insert(
        itemRows
      )
      .select(
        `
      id,
      sort_order
      `
      );

    if (
      itemInsertError ||
      !createdItems ||
      createdItems.length !==
      preparedItems.length
    ) {
      await supabase
        .from("expenses")
        .delete()
        .eq(
          "id",
          expense.id
        );

      if (receiptPath) {
        await supabase.storage
          .from("receipts")
          .remove([
            receiptPath,
          ]);
      }

      return {
        error:
          "Could not save the expense items.",
      };
    }

    const createdItemMap =
      new Map(
        createdItems.map(
          (item) => [
            item.sort_order,
            item.id,
          ]
        )
      );

    const itemSplitRows: {
      item_id: string;
      member_id: string;
      amount_owed: number;
    }[] = [];

    preparedItems.forEach(
      (
        item,
        index
      ) => {
        const itemId =
          createdItemMap.get(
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
              (converted
                .baseItems[index]
                .splitCents[
                memberId
              ] ?? 0) / 100,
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
      .insert(
        itemSplitRows
      );

    if (
      itemSplitInsertError
    ) {
      await supabase
        .from("expenses")
        .delete()
        .eq(
          "id",
          expense.id
        );

      if (receiptPath) {
        await supabase.storage
          .from("receipts")
          .remove([
            receiptPath,
          ]);
      }

      return {
        error:
          "Could not save the item assignments.",
      };
    }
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
          baseSplitCents[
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
    description: `Created expense "${title}" for ${formatMoney(totalCents / 100, currency)}${
      isForeign
        ? ` (${formatMoney(baseTotalCents / 100, baseCurrency)} at rate ${fxRate})`
        : ""
    }.`,
    metadata: {
      title,
      category,
      balanceGroup,
      amount: baseTotalCents / 100,
      originalCurrency: currency,
      originalAmount: totalCents / 100,
      fxRate,
      paidBy,
      splitMethod:
        isItemized
          ? "itemized"
          : splitMethod,

      isItemized,

      itemCount:
        isItemized
          ? preparedItems.length
          : 0,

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