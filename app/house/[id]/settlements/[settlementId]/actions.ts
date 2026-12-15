"use server";

import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/currency";
import { getHouseCurrency } from "@/lib/house-currency";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

async function getSettlementContext(
  houseId: string,
  settlementId: string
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
  // CURRENT MEMBER
  // =========================================

  const {
    data: currentMember,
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

  if (!currentMember) {
    throw new Error(
      "You are not a member of this house."
    );
  }

  // =========================================
  // SETTLEMENT
  // =========================================

  const {
    data: settlement,
  } = await supabase
    .from("settlements")
    .select(
      `
      id,
      from_member,
      to_member,
      amount,
      status
      `
    )
    .eq(
      "id",
      settlementId
    )
    .eq(
      "house_id",
      houseId
    )
    .maybeSingle();

  if (!settlement) {
    throw new Error(
      "Payment not found."
    );
  }

  return {
    supabase,
    user,
    currentMember,
    settlement,
  };
}

// =========================================
// CONFIRM PAYMENT
// =========================================

export async function confirmSettlement(
  houseId: string,
  settlementId: string
) {
  const {
    supabase,
    user,
    currentMember,
    settlement,
  } =
    await getSettlementContext(
      houseId,
      settlementId
    );

  if (
    settlement.status !==
    "pending"
  ) {
    return;
  }

  if (
    settlement.to_member !==
    currentMember.id
  ) {
    throw new Error(
      "Only the receiver can confirm this payment."
    );
  }

  // =========================================
  // UPDATE
  // =========================================

  const {
    data:
      updatedSettlement,
    error,
  } = await supabase
    .from("settlements")
    .update({
      status:
        "confirmed",

      confirmed_by:
        user.id,

      confirmed_at:
        new Date().toISOString(),

      rejected_by:
        null,

      rejected_at:
        null,
    })
    .eq(
      "id",
      settlement.id
    )
    .eq(
      "status",
      "pending"
    )
    .select(
      `
      id,
      status,
      confirmed_by,
      confirmed_at
      `
    )
    .maybeSingle();

  if (
    error ||
    !updatedSettlement ||
    updatedSettlement.status !==
      "confirmed"
  ) {
    throw new Error(
      "Could not confirm payment."
    );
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
      "confirm",

    entityType:
      "settlement",

    entityId:
      settlement.id,

    description:
      `Confirmed a payment of ${formatMoney(Number(settlement.amount), currency)}.`,

    metadata: {
      previousStatus:
        settlement.status,

      status:
        "confirmed",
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

  revalidatePath(
    `/house/${houseId}/settlements/${settlementId}`
  );
}

// =========================================
// REJECT PAYMENT
// =========================================

export async function rejectSettlement(
  houseId: string,
  settlementId: string
) {
  const {
    supabase,
    user,
    currentMember,
    settlement,
  } =
    await getSettlementContext(
      houseId,
      settlementId
    );

  if (
    settlement.status !==
    "pending"
  ) {
    return;
  }

  if (
    settlement.to_member !==
    currentMember.id
  ) {
    throw new Error(
      "Only the receiver can reject this payment."
    );
  }

  // =========================================
  // UPDATE
  // =========================================

  const {
    data:
      updatedSettlement,
    error,
  } = await supabase
    .from("settlements")
    .update({
      status:
        "rejected",

      rejected_by:
        user.id,

      rejected_at:
        new Date().toISOString(),

      confirmed_by:
        null,

      confirmed_at:
        null,
    })
    .eq(
      "id",
      settlement.id
    )
    .eq(
      "status",
      "pending"
    )
    .select(
      `
      id,
      status,
      rejected_by,
      rejected_at
      `
    )
    .maybeSingle();

  if (
    error ||
    !updatedSettlement ||
    updatedSettlement.status !==
      "rejected"
  ) {
    throw new Error(
      "Could not reject payment."
    );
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
      "reject",

    entityType:
      "settlement",

    entityId:
      settlement.id,

    description:
      `Rejected a payment of ${formatMoney(Number(settlement.amount), currency)}.`,

    metadata: {
      previousStatus:
        settlement.status,

      status:
        "rejected",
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

  revalidatePath(
    `/house/${houseId}/settlements/${settlementId}`
  );
}