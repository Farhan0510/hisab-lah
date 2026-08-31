"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function snoozeReminder(
  houseId: string,
  reminderKey: string
) {
  const supabase =
    await createClient();

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "You must be logged in.",
    };
  }

  // =========================================
  // VERIFY HOUSE MEMBERSHIP
  // =========================================

  const {
    data: membership,
    error: membershipError,
  } =
    await supabase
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

  if (
    membershipError ||
    !membership
  ) {
    return {
      error:
        "You are not a member of this house.",
    };
  }

  // =========================================
  // VALIDATE REMINDER KEY
  // =========================================

  const cleanReminderKey =
    String(
      reminderKey || ""
    ).trim();

  if (!cleanReminderKey) {
    return {
      error:
        "Invalid reminder.",
    };
  }

  if (
    cleanReminderKey.length >
    120
  ) {
    return {
      error:
        "Invalid reminder.",
    };
  }

  // =========================================
  // SNOOZE FOR 7 DAYS
  // =========================================

  const snoozedUntil =
    new Date();

  snoozedUntil.setDate(
    snoozedUntil.getDate() +
      7
  );

  const {
    error,
  } =
    await supabase
      .from(
        "reminder_snoozes"
      )
      .upsert(
        {
          user_id:
            user.id,

          house_id:
            houseId,

          reminder_key:
            cleanReminderKey,

          snoozed_until:
            snoozedUntil.toISOString(),
        },
        {
          onConflict:
            "user_id,house_id,reminder_key",
        }
      );

  if (error) {
    console.error(
      "Snooze reminder error:",
      error
    );

    return {
      error:
        "Could not snooze reminder.",
    };
  }

  revalidatePath(
    `/house/${houseId}`
  );

  return {
    error: null,
  };
}