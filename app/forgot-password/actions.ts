"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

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
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";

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