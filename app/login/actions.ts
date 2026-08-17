"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function login(formData: FormData) {
  const supabase = await createClient();

  const email =
    (formData.get("email") as string)?.trim();

  const password =
    (formData.get("password") as string) || "";

  const requestedNext =
    (formData.get("next") as string) || "/dashboard";

  const safeNext =
    requestedNext.startsWith("/") &&
    !requestedNext.startsWith("//")
      ? requestedNext
      : "/dashboard";

  const { error } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });


    

  if (error) {
    redirect(
      `/login?error=${encodeURIComponent(
        error.message
      )}&next=${encodeURIComponent(safeNext)}`
    );
  }

  redirect(safeNext);
}