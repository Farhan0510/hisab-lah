"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";

export async function deleteSettlement(
  houseId: string,
  settlementId: string
) {
  const supabase = await createClient();

  // =========================================
  // USER
  // =========================================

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
    .select(`
  id,
  from_member,
  to_member,
  amount,
  settlement_date,
  notes,
  created_by
`)
    .eq("id", houseId)
    .single();

  if (!house) {
    return {
      error: "House not found.",
    };
  }

  // =========================================
  // PAYMENT
  // =========================================

  const { data: settlement } = await supabase
  .from("settlements")
  .select(
    `
    id,
    from_member,
    to_member,
    amount,
    settlement_date,
    notes,
    created_by
    `
  )
    .eq("id", settlementId)
    .eq("house_id", houseId)
    .single();

  if (!settlement) {
    return {
      error: "Payment not found.",
    };
  }

  // =========================================
  // PERMISSION
  //
  // House owner can delete any payment.
  // Payment creator can delete their own.
  // =========================================

  const canDelete =
    house.created_by === user.id ||
    settlement.created_by === user.id;

  if (!canDelete) {
    return {
      error: "You are not allowed to delete this payment.",
    };
  }

  // =========================================
  // DELETE PAYMENT
  // =========================================

  const { error } = await supabase
    .from("settlements")
    .delete()
    .eq("id", settlementId)
    .eq("house_id", houseId);

  if (error) {
    return {
      error: "Could not delete the payment.",
    };
  }


  // =========================================
// AUDIT LOG
// =========================================

await writeAuditLog({
  supabase,
  houseId,
  userId: user.id,
  action: "delete",
  entityType: "settlement",
  entityId: settlementId,
  description: `Deleted a payment of RM ${Number(
    settlement.amount
  ).toFixed(2)}.`,
  metadata: {
    fromMember: settlement.from_member,
    toMember: settlement.to_member,
    amount: Number(settlement.amount),
    settlementDate: settlement.settlement_date,
    notes: settlement.notes,
    originalCreatedBy: settlement.created_by,
  },
});

  // =========================================
  // REFRESH
  // =========================================

revalidatePath(`/house/${houseId}`);
revalidatePath(`/house/${houseId}/activity`);
revalidatePath(`/house/${houseId}/balances`);
revalidatePath(`/house/${houseId}/settlements`);

  return {
    error: null,
  };
}