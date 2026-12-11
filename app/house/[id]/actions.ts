"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import { consumeRateLimit } from "@/lib/rate-limit";

export async function addMember(
  houseId: string,
  formData: FormData
): Promise<{ error: string } | undefined> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const displayName = String(
    formData.get("displayName") || ""
  ).trim();

  if (
    displayName.length < 2 ||
    displayName.length > 50
  ) {
    throw new Error(
      "Roommate name must be between 2 and 50 characters."
    );
  }

  // =========================================
  // VERIFY HOUSE OWNER
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, created_by")
      .eq("id", houseId)
      .single();

  if (
    !house ||
    house.created_by !== user.id
  ) {
    throw new Error(
      "You are not allowed to add members to this house."
    );
  }

  // =========================================
  // RATE LIMIT
  // =========================================

  const rateLimit =
    await consumeRateLimit(
      supabase,
      "member_add"
    );

  if (!rateLimit.allowed) {
    return {
      error:
        rateLimit.message ||
        "Too many roommates added.",
    };
  }

  // =========================================
  // CREATE PLACEHOLDER ROOMMATE
  // =========================================

  const {
    data: member,
    error,
  } = await supabase
    .from("house_members")
    .insert({
      house_id: houseId,
      user_id: null,
      display_name: displayName,
      role: "member",
    })
    .select("id")
    .single();

  if (error || !member) {
    throw new Error(
      error?.message ||
        "Could not add roommate."
    );
  }

  // =========================================
  // AUDIT LOG
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "create",
    entityType: "house_member",
    entityId: member.id,
    description: `Added roommate "${displayName}".`,
    metadata: {
      displayName,
      claimed: false,
      role: "member",
    },
  });

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    `/house/${houseId}`
  );

  revalidatePath(
    `/house/${houseId}/settings`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/balances`
  );
}