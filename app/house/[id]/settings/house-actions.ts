"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import {
  isSupportedCurrency,
} from "@/lib/currency";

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

/*
 * Owner-only. The base currency can only change while the house has
 * no expenses, settlements, recurring bills or grocery runs. The
 * check here gives a clear message; a database trigger
 * (validate_house_base_currency_change) enforces it regardless.
 */
export async function updateHouseBaseCurrency(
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

  const baseCurrency = String(
    formData.get("baseCurrency") || ""
  );

  if (!isSupportedCurrency(baseCurrency)) {
    return {
      error: "Please choose a supported currency.",
      success: null,
    };
  }

  const { data: house } = await supabase
    .from("houses")
    .select("id, name, created_by, base_currency")
    .eq("id", houseId)
    .single();

  if (!house) {
    return {
      error: "House not found.",
      success: null,
    };
  }

  if (house.created_by !== user.id) {
    return {
      error:
        "Only the house owner can change the house currency.",
      success: null,
    };
  }

  if (house.base_currency === baseCurrency) {
    return {
      error: null,
      success: "House currency is already set to that currency.",
    };
  }

  const tables = [
    "expenses",
    "settlements",
    "recurring_bills",
    "grocery_runs",
  ] as const;

  const counts = await Promise.all(
    tables.map((table) =>
      supabase
        .from(table)
        .select("id", {
          count: "exact",
          head: true,
        })
        .eq("house_id", houseId)
    )
  );

  if (counts.some((result) => result.error)) {
    return {
      error:
        "Could not check whether the currency can be changed. Please try again.",
      success: null,
    };
  }

  if (counts.some((result) => (result.count ?? 0) > 0)) {
    return {
      error:
        "The house currency can't be changed because this house already has expenses, payments, recurring bills or grocery runs.",
      success: null,
    };
  }

  const { error } = await supabase
    .from("houses")
    .update({ base_currency: baseCurrency })
    .eq("id", houseId)
    .eq("created_by", user.id);

  if (error) {
    return {
      error:
        error.message ||
        "Could not update the house currency.",
      success: null,
    };
  }

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "update",
    entityType: "house",
    entityId: houseId,
    description: `Changed house currency from ${house.base_currency} to ${baseCurrency}.`,
    metadata: {
      beforeCurrency: house.base_currency,
      afterCurrency: baseCurrency,
    },
  });

  revalidatePath(`/house/${houseId}`, "layout");

  return {
    error: null,
    success: "House currency updated.",
  };
}

/*
 * Owner-only. Off (default): "Who owes who" shows direct debts between
 * each pair of roommates. On: debts are simplified across the whole
 * house. Per-person net totals are identical either way. RLS only
 * lets the owner update houses; the check here gives a clear message.
 */
export async function updateSimplifyDebts(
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

  const simplify =
    formData.get("simplifyDebts") === "on";

  const { data: house } = await supabase
    .from("houses")
    .select("id, created_by, simplify_debts")
    .eq("id", houseId)
    .single();

  if (!house) {
    return {
      error: "House not found.",
      success: null,
    };
  }

  if (house.created_by !== user.id) {
    return {
      error:
        "Only the house owner can change how debts are shown.",
      success: null,
    };
  }

  if (house.simplify_debts === simplify) {
    return {
      error: null,
      success: "No change.",
    };
  }

  const { error } = await supabase
    .from("houses")
    .update({ simplify_debts: simplify })
    .eq("id", houseId);

  if (error) {
    return {
      error:
        error.message ||
        "Could not update the debt setting.",
      success: null,
    };
  }

  await writeAuditLog({
    supabase,
    houseId,
    userId: user.id,
    action: "update",
    entityType: "house",
    entityId: houseId,
    description: simplify
      ? "Turned on simplified debts."
      : "Turned off simplified debts (showing direct debts).",
    metadata: {
      beforeSimplifyDebts:
        house.simplify_debts,
      afterSimplifyDebts: simplify,
    },
  });

  for (const path of [
    "",
    "/settings",
    "/balances",
    "/settlements/new",
    "/activity",
  ]) {
    revalidatePath(
      `/house/${houseId}${path}`
    );
  }

  return {
    error: null,
    success: simplify
      ? "Debts are now simplified across the house."
      : "Debts are now shown directly between roommates.",
  };
}
