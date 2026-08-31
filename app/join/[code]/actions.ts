"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export async function claimMember(
  memberId: string,
  inviteCode: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const normalizedCode =
    inviteCode.trim().toUpperCase();

  if (!normalizedCode) {
    return {
      error: "Invalid invite code.",
    };
  }

  const {
    data: houseId,
    error,
  } = await supabase.rpc(
    "claim_house_member",
    {
      target_member_id: memberId,
      lookup_code: normalizedCode,
    }
  );

  if (error || !houseId) {
    return {
      error:
        error?.message ||
        "Could not claim this roommate.",
    };
  }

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

  redirect(
    `/house/${houseId}`
  );
}