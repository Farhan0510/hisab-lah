"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export async function claimMember(
  memberId: string
) {
  const supabase = await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // CLAIM PLACEHOLDER
  // =========================================

  const {
    data: houseId,
    error,
  } = await supabase.rpc(
    "claim_house_member",
    {
      target_member_id: memberId,
    }
  );

  if (error || !houseId) {
    return {
      error:
        error?.message ||
        "Could not claim this roommate.",
    };
  }

  // =========================================
  // LOAD CLAIMED MEMBER
  // =========================================

  const { data: claimedMember } =
    await supabase
      .from("house_members")
      .select(
        `
        id,
        display_name
        `
      )
      .eq("id", memberId)
      .eq("house_id", houseId)
      .eq("user_id", user.id)
      .single();

  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "claim",
    entityType: "house_member",
    entityId: memberId,
    description: `Joined the house by claiming roommate "${
      claimedMember?.display_name ||
      "Unknown"
    }".`,
    metadata: {
      memberId,
      displayName:
        claimedMember?.display_name ||
        null,
    },
  });

  // =========================================
  // REDIRECT
  // =========================================

  redirect(
    `/house/${houseId}`
  );
}