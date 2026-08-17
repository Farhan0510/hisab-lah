"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function updatePassword(
  formData: FormData
) {
  const supabase = await createClient();

  const password =
    (formData.get("password") as string) || "";

  const confirmPassword =
    (formData.get("confirmPassword") as string) || "";

  if (password.length < 6) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        "Password must be at least 6 characters."
      )}`
    );
  }

  if (password !== confirmPassword) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        "Passwords do not match."
      )}`
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        "Your reset session has expired. Request a new password reset link."
      )}`
    );
  }

  const { error } =
    await supabase.auth.updateUser({
      password,
    });

  if (error) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        error.message
      )}`
    );
  }

  redirect(
    `/login?message=${encodeURIComponent(
      "Password updated. You can now log in."
    )}`
  );
}