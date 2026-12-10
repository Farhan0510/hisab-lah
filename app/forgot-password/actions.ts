"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getSiteUrl } from "@/lib/site-url";

export async function requestPasswordReset(
  formData: FormData
) {
  const supabase = await createClient();

  const email =
    (formData.get("email") as string)?.trim();

  if (!email) {
    redirect(
      `/forgot-password?error=${encodeURIComponent(
        "Enter your email address."
      )}`
    );
  }

  const origin =
    getSiteUrl();

  const { error } =
    await supabase.auth.resetPasswordForEmail(
      email,
      {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
      }
    );

  if (error) {
    redirect(
      `/forgot-password?error=${encodeURIComponent(
        error.message
      )}`
    );
  }

  redirect(
    `/forgot-password?sent=1`
  );
}