"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export type RoommateActionState = {
  error: string | null;
  success: string | null;
};

async function verifyOwner(
  houseId: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: house } = await supabase
    .from("houses")
    .select("id, created_by")
    .eq("id", houseId)
    .single();

  if (!house) {
    redirect("/dashboard");
  }

  if (house.created_by !== user.id) {
    return {
      supabase,
      user,
      allowed: false as const,
    };
  }

  return {
    supabase,
    user,
    allowed: true as const,
  };
}

export async function renamePlaceholder(
  houseId: string,
  memberId: string,
  previousState: RoommateActionState,
  formData: FormData
): Promise<RoommateActionState> {
  const result =
    await verifyOwner(houseId);

  if (!result.allowed) {
    return {
      error:
        "Only the house owner can rename unclaimed roommates.",
      success: null,
    };
  }

  const { supabase, user } = result;

  const displayName = String(
    formData.get("displayName") || ""
  ).trim();

  if (
    displayName.length < 2 ||
    displayName.length > 50
  ) {
    return {
      error:
        "Name must be between 2 and 50 characters.",
      success: null,
    };
  }

  const { data: member } =
    await supabase
      .from("house_members")
      .select(
  "id, user_id, role, display_name"
)
      .eq("id", memberId)
      .eq("house_id", houseId)
      .single();

  if (!member) {
    return {
      error:
        "Roommate could not be found.",
      success: null,
    };
  }

  if (member.user_id) {
    return {
      error:
        "Linked roommates must change their own display name.",
      success: null,
    };
  }

  if (member.role === "owner") {
    return {
      error:
        "The house owner cannot be renamed here.",
      success: null,
    };
  }

  const { error } =
    await supabase
      .from("house_members")
      .update({
        display_name: displayName,
      })
      .eq("id", memberId)
      .eq("house_id", houseId);

  if (error) {
    return {
      error:
        error.message ||
        "Could not rename roommate.",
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
  action: "rename",
  entityType: "house_member",
  entityId: memberId,
  description: `Renamed roommate "${member.display_name}" to "${displayName}".`,
  metadata: {
    beforeName: member.display_name,
    afterName: displayName,
  },
});

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/settings`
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

  return {
    error: null,
    success:
      "Roommate renamed.",
  };
}

export async function deletePlaceholder(
  houseId: string,
  memberId: string
) {
  const result =
    await verifyOwner(houseId);

  if (!result.allowed) {
    throw new Error(
      "Only the house owner can remove unclaimed roommates."
    );
  }

  const { supabase, user } = result;

  const { data: member } =
    await supabase
      .from("house_members")
      .select(
  "id, user_id, role, display_name"
)
      .eq("id", memberId)
      .eq("house_id", houseId)
      .single();

  if (!member) {
    throw new Error(
      "Roommate could not be found."
    );
  }

  if (member.user_id) {
    throw new Error(
      "Linked roommates cannot be removed here."
    );
  }

  if (member.role === "owner") {
    throw new Error(
      "The house owner cannot be removed."
    );
  }

  // =========================================
  // CHECK WHETHER PLACEHOLDER HAS HISTORY
  // =========================================

  const [
    expensesPaid,
    expenseSplits,
    settlementsFrom,
    settlementsTo,
    recurringPaid,
    recurringSplits,
  ] = await Promise.all([
    supabase
      .from("expenses")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("paid_by", memberId),

    supabase
      .from("expense_splits")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("member_id", memberId),

    supabase
      .from("settlements")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("from_member", memberId),

    supabase
      .from("settlements")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("to_member", memberId),

    supabase
      .from("recurring_bills")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("paid_by", memberId),

    supabase
      .from("recurring_bill_splits")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("member_id", memberId),
  ]);

  const hasHistory =
    (expensesPaid.count || 0) > 0 ||
    (expenseSplits.count || 0) > 0 ||
    (settlementsFrom.count || 0) > 0 ||
    (settlementsTo.count || 0) > 0 ||
    (recurringPaid.count || 0) > 0 ||
    (recurringSplits.count || 0) > 0;

  if (hasHistory) {
    throw new Error(
      "This roommate already has expense or payment history and cannot be deleted."
    );
  }

  const { error } =
    await supabase
      .from("house_members")
      .delete()
      .eq("id", memberId)
      .eq("house_id", houseId);

  if (error) {
    throw new Error(
      error.message ||
      "Could not remove roommate."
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
  entityType: "house_member",
  entityId: memberId,
  description: `Removed roommate "${member.display_name}".`,
  metadata: {
    displayName: member.display_name,
    wasClaimed: false,
  },
});

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/settings`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );

  revalidatePath(
  `/house/${houseId}/activity`
);
}