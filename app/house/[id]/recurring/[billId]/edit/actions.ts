"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export type RecurringBillEditState = {
  error: string | null;
  success: string | null;
};

type SplitMethod =
  | "equal"
  | "exact"
  | "percentage"
  | "shares";

function getString(
  formData: FormData,
  key: string
) {
  return String(
    formData.get(key) || ""
  ).trim();
}

function toCents(value: number) {
  return Math.round(value * 100);
}

function fromCents(value: number) {
  return value / 100;
}

function nextRecurringDate(
  currentDate: string,
  frequency: string
) {
  const [
    year,
    month,
    day,
  ] = currentDate
    .split("-")
    .map(Number);

  if (
    !year ||
    !month ||
    !day
  ) {
    throw new Error(
      "Invalid recurring bill date."
    );
  }

  if (
    frequency === "weekly"
  ) {
    const date = new Date(
      Date.UTC(
        year,
        month - 1,
        day
      )
    );

    date.setUTCDate(
      date.getUTCDate() + 7
    );

    return date
      .toISOString()
      .slice(0, 10);
  }

  if (
    frequency === "monthly"
  ) {
    let nextYear = year;
    let nextMonth =
      month + 1;

    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }

    const daysInNextMonth =
      new Date(
        Date.UTC(
          nextYear,
          nextMonth,
          0
        )
      ).getUTCDate();

    const nextDay =
      Math.min(
        day,
        daysInNextMonth
      );

    return [
      nextYear,
      String(
        nextMonth
      ).padStart(2, "0"),
      String(
        nextDay
      ).padStart(2, "0"),
    ].join("-");
  }

  if (
    frequency === "yearly"
  ) {
    const nextYear =
      year + 1;

    const daysInMonth =
      new Date(
        Date.UTC(
          nextYear,
          month,
          0
        )
      ).getUTCDate();

    const nextDay =
      Math.min(
        day,
        daysInMonth
      );

    return [
      nextYear,
      String(
        month
      ).padStart(2, "0"),
      String(
        nextDay
      ).padStart(2, "0"),
    ].join("-");
  }

  throw new Error(
    "Invalid recurring frequency."
  );
}

async function verifyCanManage(
  houseId: string,
  billId: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, created_by")
      .eq("id", houseId)
      .single();

  if (!house) {
    redirect("/dashboard");
  }

  const { data: membership } =
    await supabase
      .from("house_members")
      .select("id")
      .eq("house_id", houseId)
      .eq("user_id", user.id)
      .maybeSingle();

  if (!membership) {
    redirect("/dashboard");
  }

  const { data: bill } =
    await supabase
      .from("recurring_bills")
      .select(
        `
        id,
        created_by
        `
      )
      .eq("id", billId)
      .eq("house_id", houseId)
      .single();

  if (!bill) {
    redirect(
      `/house/${houseId}/recurring`
    );
  }

  const canManage =
    house.created_by === user.id ||
    bill.created_by === user.id;

  if (!canManage) {
    redirect(
      `/house/${houseId}/recurring/${billId}`
    );
  }

  return {
    supabase,
    user,
  };
}

export async function updateRecurringBill(
  houseId: string,
  billId: string,
  previousState: RecurringBillEditState,
  formData: FormData
): Promise<RecurringBillEditState> {
  const {
    supabase,
    user,
  } = await verifyCanManage(
    houseId,
    billId
  );

  const title =
    getString(
      formData,
      "title"
    );

  const category =
    getString(
      formData,
      "category"
    );

  const amount =
    Number(
      getString(
        formData,
        "amount"
      )
    );

  const paidBy =
    getString(
      formData,
      "paidBy"
    );

  const frequency =
    getString(
      formData,
      "frequency"
    );

  const nextDueDate =
    getString(
      formData,
      "nextDueDate"
    );

  const splitMethod =
    getString(
      formData,
      "splitMethod"
    ) as SplitMethod;

  const notes =
    getString(
      formData,
      "notes"
    );

  const participants =
    Array.from(
      new Set(
        formData
          .getAll("participants")
          .map(String)
      )
    );

  if (
    !title ||
    !category ||
    !paidBy ||
    !frequency ||
    !nextDueDate ||
    !splitMethod
  ) {
    return {
      error:
        "Please complete all required fields.",
      success: null,
    };
  }

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return {
      error:
        "Enter a valid bill amount.",
      success: null,
    };
  }

  if (title.length > 100) {
    return {
      error:
        "Bill name is too long.",
      success: null,
    };
  }

  if (notes.length > 500) {
    return {
      error:
        "Notes are too long.",
      success: null,
    };
  }

  const builtInCategories = new Set([
    "rent",
    "electricity",
    "water",
    "wifi",
    "food",
    "groceries",
    "transport",
    "household",
    "other",
  ]);

  if (!builtInCategories.has(category)) {
    const {
      data: customCategory,
    } = await supabase
      .from("house_categories")
      .select("id")
      .eq("house_id", houseId)
      .ilike("name", category)
      .maybeSingle();

    if (!customCategory) {
      return {
        error:
          "Invalid category.",
        success: null,
      };
    }
  }

  const validFrequencies = [
    "weekly",
    "monthly",
    "yearly",
  ];

  if (
    !validFrequencies.includes(
      frequency
    )
  ) {
    return {
      error:
        "Invalid recurrence frequency.",
      success: null,
    };
  }

  const validSplitMethods: SplitMethod[] =
    [
      "equal",
      "exact",
      "percentage",
      "shares",
    ];

  if (
    !validSplitMethods.includes(
      splitMethod
    )
  ) {
    return {
      error:
        "Invalid split method.",
      success: null,
    };
  }

  if (
    participants.length === 0
  ) {
    return {
      error:
        "Select at least one roommate.",
      success: null,
    };
  }

  // =========================================
  // VERIFY MEMBERS
  // =========================================

  const { data: members } =
    await supabase
      .from("house_members")
      .select("id")
      .eq(
        "house_id",
        houseId
      );

  if (!members) {
    return {
      error:
        "Could not load house members.",
      success: null,
    };
  }

  const validMemberIds =
    new Set(
      members.map(
        (member) =>
          member.id
      )
    );

  if (
    !validMemberIds.has(
      paidBy
    )
  ) {
    return {
      error:
        "Invalid payer selected.",
      success: null,
    };
  }

  if (
    participants.some(
      (memberId) =>
        !validMemberIds.has(
          memberId
        )
    )
  ) {
    return {
      error:
        "One or more selected roommates are invalid.",
      success: null,
    };
  }

  // =========================================
  // BUILD SPLITS
  // =========================================

  const splitRows: {
    recurring_bill_id: string;
    member_id: string;
    split_value: number | null;
  }[] = [];

  if (
    splitMethod === "equal"
  ) {
    for (
      const memberId of participants
    ) {
      splitRows.push({
        recurring_bill_id:
          billId,
        member_id:
          memberId,
        split_value:
          null,
      });
    }
  }

  if (
    splitMethod === "exact"
  ) {
    let totalCents = 0;

    for (
      const memberId of participants
    ) {
      const value =
        Number(
          getString(
            formData,
            `split_${memberId}`
          )
        );

      if (
        !Number.isFinite(value) ||
        value < 0
      ) {
        return {
          error:
            "Enter a valid exact amount for every selected roommate.",
          success: null,
        };
      }

      totalCents +=
        toCents(value);

      splitRows.push({
        recurring_bill_id:
          billId,
        member_id:
          memberId,
        split_value:
          value,
      });
    }

    if (
      totalCents !==
      toCents(amount)
    ) {
      return {
        error:
          "Exact split amounts must equal the bill total.",
        success: null,
      };
    }
  }

  if (
    splitMethod ===
    "percentage"
  ) {
    let totalBasisPoints = 0;

    for (
      const memberId of participants
    ) {
      const value =
        Number(
          getString(
            formData,
            `split_${memberId}`
          )
        );

      if (
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
      ) {
        return {
          error:
            "Enter a valid percentage for every selected roommate.",
          success: null,
        };
      }

      totalBasisPoints +=
        Math.round(
          value * 100
        );

      splitRows.push({
        recurring_bill_id:
          billId,
        member_id:
          memberId,
        split_value:
          value,
      });
    }

    if (
      totalBasisPoints !==
      10000
    ) {
      return {
        error:
          "Percentages must total exactly 100%.",
        success: null,
      };
    }
  }

  if (
    splitMethod === "shares"
  ) {
    let totalShares = 0;

    for (
      const memberId of participants
    ) {
      const value =
        Number(
          getString(
            formData,
            `split_${memberId}`
          )
        );

      if (
        !Number.isFinite(value) ||
        value <= 0
      ) {
        return {
          error:
            "Every selected roommate must have more than 0 shares.",
          success: null,
        };
      }

      totalShares +=
        value;

      splitRows.push({
        recurring_bill_id:
          billId,
        member_id:
          memberId,
        split_value:
          value,
      });
    }

    if (
      totalShares <= 0
    ) {
      return {
        error:
          "Total shares must be greater than 0.",
        success: null,
      };
    }
  }

  // =========================================
  // LOAD OLD BILL
  // =========================================

  const { data: oldBill } =
    await supabase
      .from("recurring_bills")
      .select(
        `
        title,
        category,
        amount,
        paid_by,
        frequency,
        next_due_date,
        notes,
        split_method
        `
      )
      .eq(
        "id",
        billId
      )
      .eq(
        "house_id",
        houseId
      )
      .single();

  const {
  data: oldSplitsData,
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

const oldSplits =
  oldSplitsData ?? [];

  // =========================================
  // UPDATE BILL
  // =========================================

  const {
    error: billError,
  } = await supabase
    .from("recurring_bills")
    .update({
      title,
      category,
      amount,
      paid_by:
        paidBy,
      frequency,
      next_due_date:
        nextDueDate,
      notes:
        notes || null,
      split_method:
        splitMethod,
    })
    .eq(
      "id",
      billId
    )
    .eq(
      "house_id",
      houseId
    );

  if (billError) {
    return {
      error:
        billError.message ||
        "Could not update recurring bill.",
      success: null,
    };
  }

  // =========================================
  // REPLACE SPLITS
  // =========================================

  const {
    error: deleteSplitError,
  } = await supabase
    .from(
      "recurring_bill_splits"
    )
    .delete()
    .eq(
      "recurring_bill_id",
      billId
    );

  if (deleteSplitError) {
    // Restore old bill if possible.
    if (oldBill) {
      await supabase
        .from(
          "recurring_bills"
        )
        .update({
          title:
            oldBill.title,
          category:
            oldBill.category,
          amount:
            oldBill.amount,
          paid_by:
            oldBill.paid_by,
          frequency:
            oldBill.frequency,
          next_due_date:
            oldBill.next_due_date,
          notes:
            oldBill.notes,
          split_method:
            oldBill.split_method,
        })
        .eq(
          "id",
          billId
        );
    }

    return {
      error:
        "Could not update the bill split.",
      success: null,
    };
  }

  const {
    error: splitInsertError,
  } = await supabase
    .from(
      "recurring_bill_splits"
    )
    .insert(
      splitRows
    );

  if (splitInsertError) {
    // Try to restore the original split rows.
    if (
      oldSplits.length > 0
    ) {
      await supabase
        .from(
          "recurring_bill_splits"
        )
        .insert(
          oldSplits.map(
            (row) => ({
              recurring_bill_id:
                billId,
              member_id:
                row.member_id,
              split_value:
                row.split_value,
            })
          )
        );
    }

    // Restore old bill fields too.
    if (oldBill) {
      await supabase
        .from(
          "recurring_bills"
        )
        .update({
          title:
            oldBill.title,
          category:
            oldBill.category,
          amount:
            oldBill.amount,
          paid_by:
            oldBill.paid_by,
          frequency:
            oldBill.frequency,
          next_due_date:
            oldBill.next_due_date,
          notes:
            oldBill.notes,
          split_method:
            oldBill.split_method,
        })
        .eq(
          "id",
          billId
        );
    }

    return {
      error:
        splitInsertError.message ||
        "Could not save the new bill split.",
      success: null,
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
    entityType: "recurring_bill",
    entityId: billId,
    description: `Updated recurring bill "${title}".`,
    metadata: {
      before: oldBill
        ? {
          title: oldBill.title,
          category: oldBill.category,
          amount: Number(oldBill.amount),
          paidBy: oldBill.paid_by,
          frequency: oldBill.frequency,
          nextDueDate: oldBill.next_due_date,
          notes: oldBill.notes,
          splitMethod: oldBill.split_method,
        }
        : null,

      after: {
        title,
        category,
        amount,
        paidBy,
        frequency,
        nextDueDate,
        notes: notes || null,
        splitMethod,
        participantCount: participants.length,
      },
    },
  });

  // =========================================
  // SUCCESS
  // =========================================

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/recurring`
  );

  revalidatePath(
    `/house/${houseId}/recurring/${billId}`
  );

  revalidatePath(
    `/house/${houseId}/recurring/${billId}/edit`
  );

  return {
    error: null,
    success:
      "Recurring bill updated.",
  };
}

export async function toggleRecurringBill(
  houseId: string,
  billId: string,
  isActive: boolean
) {
  const {
    supabase,
    user,
  } = await verifyCanManage(
    houseId,
    billId
  );

  const { data: bill } =
  await supabase
    .from("recurring_bills")
    .select("title")
    .eq("id", billId)
    .eq("house_id", houseId)
    .single();

  const {
    error,
  } = await supabase
    .from(
      "recurring_bills"
    )
    .update({
      is_active:
        isActive,
    })
    .eq(
      "id",
      billId
    )
    .eq(
      "house_id",
      houseId
    );

  if (error) {
    throw new Error(
      error.message ||
      "Could not update recurring bill."
    );
  }

  await writeAuditLog({
  supabase,
  houseId,
  userId: user.id,
  action: isActive ? "resume" : "pause",
  entityType: "recurring_bill",
  entityId: billId,
  description: isActive
    ? `Resumed recurring bill "${bill?.title || "Unknown"}".`
    : `Paused recurring bill "${bill?.title || "Unknown"}".`,
  metadata: {
    title: bill?.title || null,
    isActive,
  },
});

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/recurring`
  );

  revalidatePath(
    `/house/${houseId}/recurring/${billId}`
  );

  redirect(
    `/house/${houseId}/recurring/${billId}`
  );
}

export async function deleteRecurringBill(
  houseId: string,
  billId: string
) {
  const {
    supabase,
    user,
  } = await verifyCanManage(
    houseId,
    billId
  );

  // =========================================
  // LOAD BILL BEFORE DELETE
  // =========================================

  const { data: billToDelete } =
    await supabase
      .from("recurring_bills")
      .select(
        `
      title,
      category,
      amount,
      paid_by,
      frequency,
      next_due_date,
      notes,
      split_method,
      is_active,
      created_by
      `
      )
      .eq("id", billId)
      .eq("house_id", houseId)
      .single();

  const {
    error,
  } = await supabase
    .from(
      "recurring_bills"
    )
    .delete()
    .eq(
      "id",
      billId
    )
    .eq(
      "house_id",
      houseId
    );

  if (error) {
    throw new Error(
      error.message ||
      "Could not delete recurring bill."
    );
  }

  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "delete",
    entityType: "recurring_bill",
    entityId: billId,
    description: `Deleted recurring bill "${billToDelete?.title || "Unknown"
      }"${billToDelete
        ? ` for RM ${Number(
          billToDelete.amount
        ).toFixed(2)}`
        : ""
      }.`,
    metadata: billToDelete
      ? {
        title: billToDelete.title,
        category: billToDelete.category,
        amount: Number(
          billToDelete.amount
        ),
        paidBy:
          billToDelete.paid_by,
        frequency:
          billToDelete.frequency,
        nextDueDate:
          billToDelete.next_due_date,
        splitMethod:
          billToDelete.split_method,
        notes:
          billToDelete.notes,
        wasActive:
          billToDelete.is_active,
        originalCreatedBy:
          billToDelete.created_by,
      }
      : null,
  });

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/recurring`
  );

  redirect(
    `/house/${houseId}/recurring`
  );
}


export async function createExpenseFromRecurringBill(
  houseId: string,
  billId: string,
  expectedDueDate: string
) {
  const supabase =
    await createClient();

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // VERIFY HOUSE MEMBER
  // =========================================

  const {
    data: membership,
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

  if (!membership) {
    redirect("/dashboard");
  }

  // =========================================
  // LOAD BILL
  // =========================================

  const {
    data: bill,
  } = await supabase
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
      split_method
      `
    )
    .eq(
      "id",
      billId
    )
    .eq(
      "house_id",
      houseId
    )
    .maybeSingle();

  if (!bill) {
    redirect(
      `/house/${houseId}/recurring`
    );
  }

  // Prevent stale/double submission.
  if (
    bill.next_due_date !==
    expectedDueDate
  ) {
    redirect(
      `/house/${houseId}/recurring/${billId}?created=already`
    );
  }

  // =========================================
  // CHECK EXISTING CYCLE
  // =========================================

  const {
    data: existingExpense,
  } = await supabase
    .from("expenses")
    .select("id")
    .eq(
      "house_id",
      houseId
    )
    .eq(
      "recurring_bill_id",
      billId
    )
    .eq(
      "recurring_due_date",
      expectedDueDate
    )
    .maybeSingle();

  if (existingExpense) {
    redirect(
      `/house/${houseId}/expenses/${existingExpense.id}`
    );
  }

  // =========================================
  // LOAD RECURRING SPLITS
  // =========================================

  const {
    data: recurringSplitsData,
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

  const recurringSplits =
    recurringSplitsData ?? [];

  if (
    recurringSplits.length ===
    0
  ) {
    throw new Error(
      "This recurring bill has no split information."
    );
  }

  const amount =
    Number(bill.amount);

  const totalCents =
    toCents(amount);

  const splitAmounts: {
    member_id: string;
    amount_owed: number;
  }[] = [];

  // =========================================
  // EQUAL
  // =========================================

  if (
    bill.split_method ===
    "equal"
  ) {
    const count =
      recurringSplits.length;

    const base =
      Math.floor(
        totalCents / count
      );

    let remainder =
      totalCents -
      base * count;

    for (
      const row of recurringSplits
    ) {
      const cents =
        base +
        (remainder > 0
          ? 1
          : 0);

      if (remainder > 0) {
        remainder -= 1;
      }

      splitAmounts.push({
        member_id:
          row.member_id,
        amount_owed:
          fromCents(cents),
      });
    }
  }

  // =========================================
  // EXACT
  // =========================================

  if (
    bill.split_method ===
    "exact"
  ) {
    let assignedCents = 0;

    for (
      const row of recurringSplits
    ) {
      const value =
        Number(
          row.split_value
        );

      const cents =
        toCents(value);

      assignedCents += cents;

      splitAmounts.push({
        member_id:
          row.member_id,
        amount_owed:
          fromCents(cents),
      });
    }

    if (
      assignedCents !==
      totalCents
    ) {
      throw new Error(
        "Recurring bill exact splits no longer match the total."
      );
    }
  }

  // =========================================
  // PERCENTAGE
  // =========================================

  if (
    bill.split_method ===
    "percentage"
  ) {
    let assignedCents = 0;

    recurringSplits.forEach(
      (row, index) => {
        const percentage =
          Number(
            row.split_value
          );

        let cents: number;

        if (
          index ===
          recurringSplits.length -
            1
        ) {
          cents =
            totalCents -
            assignedCents;
        } else {
          cents =
            Math.round(
              totalCents *
                (percentage /
                  100)
            );

          assignedCents +=
            cents;
        }

        splitAmounts.push({
          member_id:
            row.member_id,
          amount_owed:
            fromCents(cents),
        });
      }
    );
  }

  // =========================================
  // SHARES
  // =========================================

  if (
    bill.split_method ===
    "shares"
  ) {
    const totalShares =
      recurringSplits.reduce(
        (total, row) =>
          total +
          Number(
            row.split_value
          ),
        0
      );

    if (
      totalShares <= 0
    ) {
      throw new Error(
        "Recurring bill has invalid share values."
      );
    }

    let assignedCents = 0;

    recurringSplits.forEach(
      (row, index) => {
        const shares =
          Number(
            row.split_value
          );

        let cents: number;

        if (
          index ===
          recurringSplits.length -
            1
        ) {
          cents =
            totalCents -
            assignedCents;
        } else {
          cents =
            Math.round(
              totalCents *
                (shares /
                  totalShares)
            );

          assignedCents +=
            cents;
        }

        splitAmounts.push({
          member_id:
            row.member_id,
          amount_owed:
            fromCents(cents),
        });
      }
    );
  }

  if (
    splitAmounts.length ===
    0
  ) {
    throw new Error(
      "Could not calculate expense splits."
    );
  }

  // =========================================
  // CREATE EXPENSE
  // =========================================

  const {
    data: expense,
    error: expenseError,
  } = await supabase
    .from("expenses")
    .insert({
      house_id:
        houseId,
      title:
        bill.title,
      category:
        bill.category,
      amount,
      paid_by:
        bill.paid_by,
      split_method:
        bill.split_method,
      expense_date:
        expectedDueDate,
      notes:
        bill.notes || null,
      created_by:
        user.id,
      recurring_bill_id:
        billId,
      recurring_due_date:
        expectedDueDate,
    })
    .select("id")
    .single();

  if (
    expenseError ||
    !expense
  ) {
    if (
      expenseError?.code ===
      "23505"
    ) {
      const {
        data: duplicate,
      } = await supabase
        .from("expenses")
        .select("id")
        .eq(
          "recurring_bill_id",
          billId
        )
        .eq(
          "recurring_due_date",
          expectedDueDate
        )
        .maybeSingle();

      if (duplicate) {
        redirect(
          `/house/${houseId}/expenses/${duplicate.id}`
        );
      }
    }

    throw new Error(
      expenseError?.message ||
        "Could not create expense."
    );
  }

  // =========================================
  // CREATE EXPENSE SPLITS
  // =========================================

  const {
    error: splitError,
  } = await supabase
    .from("expense_splits")
    .insert(
      splitAmounts.map(
        (split) => ({
          expense_id:
            expense.id,
          member_id:
            split.member_id,
          amount_owed:
            split.amount_owed,
        })
      )
    );

  if (splitError) {
    await supabase
      .from("expenses")
      .delete()
      .eq(
        "id",
        expense.id
      );

    throw new Error(
      splitError.message ||
        "Could not create expense splits."
    );
  }

  // =========================================
  // ADVANCE NEXT DUE DATE
  // =========================================

  const nextDueDate =
    nextRecurringDate(
      expectedDueDate,
      bill.frequency
    );

  const {
    error: advanceError,
  } = await supabase
    .from("recurring_bills")
    .update({
      next_due_date:
        nextDueDate,
    })
    .eq(
      "id",
      billId
    )
    .eq(
      "house_id",
      houseId
    )
    .eq(
      "next_due_date",
      expectedDueDate
    );

  if (advanceError) {
    await supabase
      .from("expense_splits")
      .delete()
      .eq(
        "expense_id",
        expense.id
      );

    await supabase
      .from("expenses")
      .delete()
      .eq(
        "id",
        expense.id
      );

    throw new Error(
      advanceError.message ||
        "Could not advance recurring bill."
    );
  }

  // =========================================
  // AUDIT
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId:
      user.id,
    action:
      "create",
    entityType:
      "expense",
    entityId:
      expense.id,
    description:
      `Created expense "${bill.title}" from recurring bill.`,
    metadata: {
      recurringBillId:
        billId,
      recurringDueDate:
        expectedDueDate,
      nextDueDate,
      amount,
      splitMethod:
        bill.split_method,
      participantCount:
        splitAmounts.length,
    },
  });

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/expenses`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/recurring`
  );

  revalidatePath(
    `/house/${houseId}/recurring/${billId}`
  );

  redirect(
    `/house/${houseId}/expenses/${expense.id}?fromRecurring=1`
  );
}