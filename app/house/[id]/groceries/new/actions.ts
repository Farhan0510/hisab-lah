"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function cleanTitle(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function cleanDate(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function fail(
  houseId: string,
  message: string
): never {
  redirect(
    `/house/${houseId}/groceries/new?error=${encodeURIComponent(
      message
    )}`
  );
}

export async function createGroceryRun(
  houseId: string,
  formData: FormData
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
  // VERIFY HOUSE MEMBERSHIP
  // =========================================

  const {
    data: currentMember,
    error: membershipError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    membershipError ||
    !currentMember
  ) {
    redirect("/dashboard");
  }

  // =========================================
  // INPUT
  // =========================================

  const title = cleanTitle(
    formData.get("title")
  );

  const shoppingDate = cleanDate(
    formData.get("shoppingDate")
  );

  const requestedMemberIds =
    formData
      .getAll("memberIds")
      .map((value) =>
        String(value)
      )
      .filter(Boolean);

  const memberIds = [
    ...new Set(
      requestedMemberIds
    ),
  ];

  if (
    title.length < 1 ||
    title.length > 120
  ) {
    fail(
      houseId,
      "Enter a grocery run name between 1 and 120 characters."
    );
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      shoppingDate
    )
  ) {
    fail(
      houseId,
      "Choose a valid shopping date."
    );
  }

  if (memberIds.length === 0) {
    fail(
      houseId,
      "Select at least one roommate for this grocery run."
    );
  }

  // =========================================
  // VERIFY SELECTED MEMBERS BELONG TO HOUSE
  // =========================================

  const {
    data: validMembers,
    error: membersError,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .in("id", memberIds);

  if (membersError) {
    fail(
      houseId,
      "Could not verify the selected roommates."
    );
  }

  const validMemberIds =
    new Set(
      (validMembers ?? []).map(
        (member) =>
          member.id
      )
    );

  if (
    validMemberIds.size !==
    memberIds.length
  ) {
    fail(
      houseId,
      "One or more selected roommates are not part of this house."
    );
  }

  // =========================================
  // CREATE RUN
  // =========================================

  const {
    data: groceryRun,
    error: runError,
  } = await supabase
    .from("grocery_runs")
    .insert({
      house_id: houseId,
      title,
      shopping_date:
        shoppingDate,
      status: "draft",
      created_by: user.id,
    })
    .select("id")
    .single();

  if (
    runError ||
    !groceryRun
  ) {
    fail(
      houseId,
      "Could not create the grocery run."
    );
  }

  // =========================================
  // ADD PARTICIPANTS
  // =========================================

  const participantRows =
    memberIds.map(
      (memberId) => ({
        grocery_run_id:
          groceryRun.id,
        member_id:
          memberId,
      })
    );

  const {
    error: participantError,
  } = await supabase
    .from(
      "grocery_run_members"
    )
    .insert(
      participantRows
    );

  if (participantError) {
    // Best-effort cleanup so a failed participant insert
    // does not leave an empty draft behind.
    await supabase
      .from("grocery_runs")
      .delete()
      .eq("id", groceryRun.id)
      .eq("house_id", houseId);

    fail(
      houseId,
      "Could not add the selected roommates to the grocery run."
    );
  }

  // =========================================
  // OPEN RUN
  // =========================================

  redirect(
    `/house/${houseId}/groceries/${groceryRun.id}`
  );
}