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
  } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  const snoozedUntil =
    new Date();

  snoozedUntil.setDate(
    snoozedUntil.getDate() + 7
  );

  await supabase
    .from("reminder_snoozes")
    .upsert(
      {
        user_id: user.id,
        house_id: houseId,
        reminder_key:
          reminderKey,
        snoozed_until:
          snoozedUntil.toISOString(),
      },
      {
        onConflict:
          "user_id,house_id,reminder_key",
      }
    );

  revalidatePath(
    `/house/${houseId}`
  );
}