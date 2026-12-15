"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export async function deleteSettlement(
  houseId: string,
  settlementId: string
) {
  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "You must be logged in.",
    };
  }

  // =========================================
  // HOUSE
  // =========================================

  const {
    data: house,
    error: houseError,
  } = await supabase
    .from("houses")
    .select(
      `
      id,
      created_by,
      base_currency
      `
    )
    .eq("id", houseId)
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

  const currency = house.base_currency;

  // =========================================
  // PAYMENT
  //
  // Load details before deletion so the
  // deleted payment can still be described
  // in the audit log.
  // =========================================

  const {
    data: settlement,
    error: settlementError,
  } = await supabase
    .from("settlements")
    .select(
      `
      id,
      from_member,
      to_member,
      amount,
      settlement_date,
      notes,
      proof_url,
      created_by,
      status
      `
    )
    .eq("id", settlementId)
    .eq("house_id", houseId)
    .single();

  if (
    settlementError ||
    !settlement
  ) {
    return {
      error:
        "Payment not found.",
    };
  }

  // =========================================
  // PERMISSION
  //
  // House owner OR payment creator.
  // =========================================

  const canDelete =
    house.created_by ===
      user.id ||
    settlement.created_by ===
      user.id;

  if (!canDelete) {
    return {
      error:
        "You are not allowed to delete this payment.",
    };
  }

  // =========================================
  // DELETE PAYMENT
  // =========================================

  const {
    error: deleteError,
  } = await supabase
    .from("settlements")
    .delete()
    .eq("id", settlementId)
    .eq("house_id", houseId);

  if (deleteError) {
    console.error(
      "Delete settlement error:",
      deleteError
    );

    return {
      error:
        "Could not delete the payment.",
    };
  }

  // =========================================
  // AUDIT LOG
  //
  // Write after successful DB deletion using
  // the payment details loaded above.
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId:
      user.id,

    action:
      "delete",

    entityType:
      "settlement",

    entityId:
      settlementId,

    description:
      `Deleted a payment of ${formatMoney(Number(settlement.amount), currency)}.`,

    metadata: {
      fromMember:
        settlement.from_member,

      toMember:
        settlement.to_member,

      amount:
        Number(
          settlement.amount
        ),

      settlementDate:
        settlement.settlement_date,

      notes:
        settlement.notes,

      status:
        settlement.status,

      hadPaymentProof:
        Boolean(
          settlement.proof_url
        ),

      originalCreatedBy:
        settlement.created_by,
    },
  });

  // =========================================
  // DELETE PAYMENT PROOF
  //
  // The DB payment has already been deleted,
  // so storage cleanup is best-effort only.
  // =========================================

  if (settlement.proof_url) {
    const {
      error: proofDeleteError,
    } = await supabase.storage
      .from("payment-proofs")
      .remove([
        settlement.proof_url,
      ]);

    if (proofDeleteError) {
      console.error(
        "Payment deleted, but proof cleanup failed:",
        proofDeleteError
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
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );

  revalidatePath(
    `/house/${houseId}/settlements`
  );

  return {
    error: null,
  };
}