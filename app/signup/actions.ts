"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function signup(formData: FormData) {
  const supabase = await createClient();

  const name =
    (formData.get("name") as string)?.trim();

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

  if (!name || !email || !password) {
    redirect(
      `/signup?error=${encodeURIComponent(
        "Please fill in all fields"
      )}&next=${encodeURIComponent(safeNext)}`
    );
  }

  const { data, error } =
    await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: name,
        },
      },
    });

  if (error) {
    redirect(
      `/signup?error=${encodeURIComponent(
        error.message
      )}&next=${encodeURIComponent(safeNext)}`
    );
  }

  if (data.user) {
    const { error: profileError } =
      await supabase
        .from("profiles")
        .insert({
          id: data.user.id,
          display_name: name,
        });

    if (profileError) {
      console.error(
        "Profile creation failed:",
        profileError.message
      );
    }
  }

  redirect(safeNext);
} 