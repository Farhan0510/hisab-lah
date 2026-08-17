"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";

export type HouseNameActionState = {
  error: string | null;
  success: string | null;
};

export async function updateHouseName(
  houseId: string,
  previousState: HouseNameActionState,
  formData: FormData
): Promise<HouseNameActionState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const houseName = String(
    formData.get("houseName") || ""
  ).trim();

  if (
    houseName.length < 2 ||
    houseName.length > 60
  ) {
    return {
      error:
        "House name must be between 2 and 60 characters.",
      success: null,
    };
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select(
        "id, name, created_by"
      )
      .eq("id", houseId)
      .single();

  if (!house) {
    return {
      error: "House not found.",
      success: null,
    };
  }

  // =========================================
  // PERMISSION
  // =========================================

  if (
    house.created_by !==
    user.id
  ) {
    return {
      error:
        "Only the house owner can change the house name.",
      success: null,
    };
  }

  // =========================================
  // UPDATE HOUSE NAME
  // =========================================

  const { error } =
    await supabase
      .from("houses")
      .update({
        name: houseName,
      })
      .eq("id", houseId)
      .eq(
        "created_by",
        user.id
      );

  if (error) {
    return {
      error:
        error.message ||
        "Could not update house name.",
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
    entityType: "house",
    entityId: houseId,
    description: `Renamed house "${house.name}" to "${houseName}".`,
    metadata: {
      beforeName:
        house.name,
      afterName:
        houseName,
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
    `/house/${houseId}/insights`
  );

  return {
    error: null,
    success:
      "House name updated.",
  };
}