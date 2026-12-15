"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { getHouseCurrency } from "@/lib/house-currency";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

import {
  calculateBalances,
  simplifyDebts,
} from "@/lib/balances";
import { consumeRateLimit } from "@/lib/rate-limit";

export type SettlementActionState = {
  error: string | null;
};

export async function createSettlement(
  houseId: string,
  previousState: SettlementActionState,
  formData: FormData
): Promise<SettlementActionState> {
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

  const fromMember =
    formData.get(
      "fromMember"
    ) as string;

  const toMember =
    formData.get(
      "toMember"
    ) as string;

  const amount =
    Number(
      formData.get(
        "amount"
      )
    );

  const settlementDate =
    formData.get(
      "settlementDate"
    ) as string;

  const notes =
    (
      formData.get(
        "notes"
      ) as string
    )?.trim() ||
    null;

  const proofFile =
    formData.get(
      "paymentProof"
    ) as File | null;

  const hasProof =
    Boolean(
      proofFile &&
        proofFile.size > 0
    );

  // =========================================
  // BASIC VALIDATION
  // =========================================

  if (
    !fromMember ||
    !toMember ||
    !Number.isFinite(
      amount
    ) ||
    amount <= 0 ||
    !settlementDate
  ) {
    return {
      error:
        "Please complete all required fields.",
    };
  }

  if (
    fromMember ===
    toMember
  ) {
    return {
      error:
        "The person paying and the person receiving cannot be the same.",
    };
  }

  // =========================================
  // CURRENT USER MEMBERSHIP
  // =========================================

  const {
    data:
      currentMember,
    error:
      currentMemberError,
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
      .eq(
        "user_id",
        user.id
      )
      .maybeSingle();

  if (
    currentMemberError ||
    !currentMember
  ) {
    return {
      error:
        "You are not allowed to record payments for this house.",
    };
  }

  // =========================================
  // HOUSE MEMBERS
  // =========================================

  const {
    data:
      membersData,
    error:
      membersError,
  } =
    await supabase
      .from(
        "house_members"
      )
      .select(
        `
        id,
        display_name,
        user_id,
        role,
        created_at
        `
      )
      .eq(
        "house_id",
        houseId
      );

  if (membersError) {
    return {
      error:
        "Could not verify house members.",
    };
  }

  const members =
    membersData ?? [];

  const validMemberIds =
    new Set(
      members.map(
        (member) =>
          member.id
      )
    );

  if (
    !validMemberIds.has(
      fromMember
    ) ||
    !validMemberIds.has(
      toMember
    )
  ) {
    return {
      error:
        "One or both selected roommates are invalid.",
    };
  }

  // =========================================
  // EXPENSES
  // =========================================

  const {
    data:
      expensesData,
    error:
      expensesError,
  } =
    await supabase
      .from(
        "expenses"
      )
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        expense_date,
        notes
        `
      )
      .eq(
        "house_id",
        houseId
      );

  if (expensesError) {
    return {
      error:
        "Could not verify the current balance.",
    };
  }

  const expenses =
    expensesData ?? [];

  // =========================================
  // EXPENSE SPLITS
  // =========================================

  let splits: {
    expense_id: string;
    member_id: string;
    amount_owed:
      | number
      | string;
  }[] = [];

  const expenseIds =
    expenses.map(
      (expense) =>
        expense.id
    );

  if (
    expenseIds.length >
    0
  ) {
    const {
      data:
        splitData,
      error:
        splitError,
    } =
      await supabase
        .from(
          "expense_splits"
        )
        .select(
          `
          expense_id,
          member_id,
          amount_owed
          `
        )
        .in(
          "expense_id",
          expenseIds
        );

    if (splitError) {
      return {
        error:
          "Could not verify the current balance.",
      };
    }

    splits =
      splitData ?? [];
  }

  // =========================================
  // EXISTING SETTLEMENTS
  // =========================================

  const {
    data:
      settlementsData,
    error:
      settlementsError,
  } =
    await supabase
      .from(
        "settlements"
      )
      .select(
        `
        id,
        from_member,
        to_member,
        amount,
        settlement_date,
        status
        `
      )
      .eq(
        "house_id",
        houseId
      );

  if (
    settlementsError
  ) {
    return {
      error:
        "Could not verify the current balance.",
    };
  }

  const allSettlements =
    settlementsData ?? [];

  const confirmedSettlements =
    allSettlements.filter(
      (settlement) =>
        settlement.status ===
        "confirmed"
    );

  // =========================================
  // CALCULATE CURRENT DEBT
  // =========================================

  const balances =
    calculateBalances(
      members,
      expenses,
      splits,
      confirmedSettlements
    );

  const debts =
    simplifyDebts(
      balances
    );

  const matchingDebt =
    debts.find(
      (debt) =>
        debt.fromMemberId ===
          fromMember &&
        debt.toMemberId ===
          toMember
    );

  const pendingAmount =
    allSettlements
      .filter(
        (settlement) =>
          settlement.status ===
            "pending" &&
          settlement.from_member ===
            fromMember &&
          settlement.to_member ===
            toMember
      )
      .reduce(
        (
          total,
          settlement
        ) =>
          total +
          Number(
            settlement.amount
          ),
        0
      );

  if (
    !matchingDebt ||
    matchingDebt.amount <=
      0
  ) {
    return {
      error:
        "These roommates do not currently have a debt in this direction.",
    };
  }

  const amountCents =
    Math.round(
      amount * 100
    );

  const remainingAvailable =
    Math.max(
      0,
      matchingDebt.amount -
        pendingAmount
    );

  const maximumCents =
    Math.round(
      remainingAvailable *
        100
    );

  if (
    maximumCents <=
    0
  ) {
    return {
      error:
        "This debt is already covered by a payment waiting for confirmation.",
    };
  }

  if (
    amountCents >
    maximumCents
  ) {
    const currency = await getHouseCurrency(supabase, houseId);
    return {
      error:
        `The maximum payment is ${formatMoney(maximumCents / 100, currency)}.`,
    };
  }

  // =========================================
  // PREPARE PAYMENT PROOF
  // =========================================

  const settlementId =
    crypto.randomUUID();

  let proofPath:
    | string
    | null = null;

  if (
    hasProof &&
    proofFile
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
        proofFile.type
      )
    ) {
      return {
        error:
          "Payment proof must be a JPG, PNG, WEBP, HEIC or HEIF image.",
      };
    }

    if (
      proofFile.size >
      10 *
        1024 *
        1024
    ) {
      return {
        error:
          "Payment proof must be under 10 MB.",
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
      proofFile.name
        .split(".")
        .pop()
        ?.toLowerCase() ||
      "jpg";

    proofPath =
      `${houseId}/${settlementId}-${Date.now()}.${extension}`;

    const {
      error:
        uploadError,
    } =
      await supabase.storage
        .from(
          "payment-proofs"
        )
        .upload(
          proofPath,
          proofFile,
          {
            contentType:
              proofFile.type,

            upsert:
              false,
          }
        );

    if (
      uploadError
    ) {
      return {
        error:
          "Could not upload payment proof.",
      };
    }
  }

  // =========================================
  // INSERT PAYMENT ONCE
  // =========================================

  const {
    data:
      settlement,
    error:
      insertError,
  } =
    await supabase
      .from(
        "settlements"
      )
      .insert({
        id:
          settlementId,

        house_id:
          houseId,

        from_member:
          fromMember,

        to_member:
          toMember,

        amount:
          amountCents /
          100,

        settlement_date:
          settlementDate,

        notes,

        proof_url:
          proofPath,

        created_by:
          user.id,

        status:
          "pending",

        confirmed_by:
          null,

        confirmed_at:
          null,

        rejected_by:
          null,

        rejected_at:
          null,
      })
      .select(
        "id"
      )
      .single();

  if (
    insertError ||
    !settlement
  ) {
    /*
     * Proof was uploaded before the DB insert.
     * Clean it if the settlement could not be
     * created.
     */
    if (proofPath) {
      const {
        error:
          proofCleanupError,
      } =
        await supabase.storage
          .from(
            "payment-proofs"
          )
          .remove([
            proofPath,
          ]);

      if (
        proofCleanupError
      ) {
        console.error(
          "Settlement insert failed and proof cleanup also failed:",
          proofCleanupError
        );
      }
    }

    return {
      error:
        insertError?.message ||
        "Could not record the payment.",
    };
  }

  // =========================================
  // AUDIT LOG
  // =========================================

  const currency = await getHouseCurrency(supabase, houseId);
  await writeAuditLog({
    supabase,

    houseId,

    userId:
      user.id,

    action:
      "create",

    entityType:
      "settlement",

    entityId:
      settlement.id,

    description:
      `Submitted a payment of ${formatMoney(amountCents / 100, currency)} for confirmation.`,

    metadata: {
      fromMember,

      toMember,

      amount:
        amountCents /
        100,

      settlementDate,

      notes,

      proofUrl:
        proofPath,

      status:
        "pending",
    },
  });

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  // =========================================
  // SUCCESS
  // =========================================

  redirect(
    `/house/${houseId}/settlements/${settlement.id}`
  );
}