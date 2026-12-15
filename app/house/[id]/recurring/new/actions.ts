"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { getHouseCurrency } from "@/lib/house-currency";
import { parseBillCurrency } from "@/lib/expense-currency";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export type RecurringBillActionState = {
  error: string | null;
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

export async function createRecurringBill(
  houseId: string,
  previousState: RecurringBillActionState,
  formData: FormData
): Promise<RecurringBillActionState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const title = getString(
    formData,
    "title"
  );

  const category = getString(
    formData,
    "category"
  );

  const amount = Number(
    getString(
      formData,
      "amount"
    )
  );

  const houseCurrency =
    await getHouseCurrency(
      supabase,
      houseId
    );

  const billCurrencyInput =
    parseBillCurrency(
      formData,
      houseCurrency
    );

  if (!billCurrencyInput.ok) {
    return {
      error:
        billCurrencyInput.error,
    };
  }

  const currency =
    billCurrencyInput.currency;

  const paidBy = getString(
    formData,
    "paidBy"
  );

  const frequency = getString(
    formData,
    "frequency"
  );

  const nextDueDate = getString(
    formData,
    "nextDueDate"
  );

  const splitMethod = getString(
    formData,
    "splitMethod"
  ) as SplitMethod;

  const notes = getString(
    formData,
    "notes"
  );

  const participants =
    formData
      .getAll("participants")
      .map(String);

  // =========================================
  // BASIC VALIDATION
  // =========================================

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
    };
  }

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return {
      error:
        "Enter a valid bill amount.",
    };
  }

  if (title.length > 100) {
    return {
      error:
        "Bill name is too long.",
    };
  }

  if (notes.length > 500) {
    return {
      error:
        "Notes are too long.",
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
    };
  }

  if (
    participants.length === 0
  ) {
    return {
      error:
        "Select at least one roommate.",
    };
  }

  // =========================================
  // VERIFY HOUSE MEMBERSHIP
  // =========================================

  const { data: members } =
    await supabase
      .from("house_members")
      .select(
        "id, user_id"
      )
      .eq("house_id", houseId);

  if (!members) {
    return {
      error:
        "Could not load house members.",
    };
  }

  const currentMember =
    members.find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    return {
      error:
        "You are not a member of this house.",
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
    };
  }

  const uniqueParticipants =
    Array.from(
      new Set(
        participants
      )
    );

  if (
    uniqueParticipants.some(
      (memberId) =>
        !validMemberIds.has(
          memberId
        )
    )
  ) {
    return {
      error:
        "One or more selected roommates are invalid.",
    };
  }

  // =========================================
  // SPLIT VALIDATION
  // =========================================

  const splitRows: {
    member_id: string;
    split_value: number | null;
  }[] = [];

  if (
    splitMethod === "equal"
  ) {
    for (
      const memberId of uniqueParticipants
    ) {
      splitRows.push({
        member_id: memberId,
        split_value: null,
      });
    }
  }

  if (
    splitMethod === "exact"
  ) {
    let totalCents = 0;

    for (
      const memberId of uniqueParticipants
    ) {
      const value = Number(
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
        };
      }

      totalCents +=
        toCents(value);

      splitRows.push({
        member_id: memberId,
        split_value: value,
      });
    }

    if (
      totalCents !==
      toCents(amount)
    ) {
      return {
        error:
          "Exact split amounts must equal the bill total.",
      };
    }
  }

  if (
    splitMethod ===
    "percentage"
  ) {
    let totalBasisPoints = 0;

    for (
      const memberId of uniqueParticipants
    ) {
      const value = Number(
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
        };
      }

      totalBasisPoints +=
        Math.round(
          value * 100
        );

      splitRows.push({
        member_id: memberId,
        split_value: value,
      });
    }

    if (
      totalBasisPoints !==
      10000
    ) {
      return {
        error:
          "Percentages must total exactly 100%.",
      };
    }
  }

  if (
    splitMethod === "shares"
  ) {
    let totalShares = 0;

    for (
      const memberId of uniqueParticipants
    ) {
      const value = Number(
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
        };
      }

      totalShares += value;

      splitRows.push({
        member_id: memberId,
        split_value: value,
      });
    }

    if (totalShares <= 0) {
      return {
        error:
          "Total shares must be greater than 0.",
      };
    }
  }

  // =========================================
  // CREATE BILL
  // =========================================

  const {
    data: recurringBill,
    error: billError,
  } = await supabase
    .from("recurring_bills")
    .insert({
      house_id: houseId,
      title,
      category,
      amount,
      currency,
      paid_by: paidBy,
      frequency,
      next_due_date:
        nextDueDate,
      notes:
        notes || null,
      is_active: true,
      split_method:
        splitMethod,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (
    billError ||
    !recurringBill
  ) {
    console.error(
      "Recurring bill insert error:",
      billError
    );

    return {
      error:
        billError?.message ||
        "Could not save recurring bill.",
    };
  }

  // =========================================
  // CREATE SPLITS
  // =========================================

  const rowsToInsert =
    splitRows.map(
      (row) => ({
        recurring_bill_id:
          recurringBill.id,
        member_id:
          row.member_id,
        split_value:
          row.split_value,
      })
    );

  const { error: splitError } =
    await supabase
      .from(
        "recurring_bill_splits"
      )
      .insert(
        rowsToInsert
      );

  if (splitError) {
    console.error(
      "Recurring split insert error:",
      splitError
    );

    // Cleanup so we don't leave a broken
    // recurring bill without its participants.
    await supabase
      .from("recurring_bills")
      .delete()
      .eq(
        "id",
        recurringBill.id
      );

    return {
      error:
        splitError.message ||
        "Could not save the recurring bill split.",
    };
  }


  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "create",
    entityType: "recurring_bill",
    entityId: recurringBill.id,
    description: `Created recurring bill "${title}" for ${formatMoney(amount, currency)}.`,
    metadata: {
      title,
      category,
      amount,
      paidBy,
      frequency,
      nextDueDate,
      splitMethod,
      participantCount: uniqueParticipants.length,
      notes: notes || null,
    },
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