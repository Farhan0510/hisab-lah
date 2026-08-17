"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type ProfileActionState = {
  error: string | null;
  success: string | null;
};

export async function logout() {
  const supabase = await createClient();

  await supabase.auth.signOut();

  redirect("/login");
}

export async function updateDisplayName(
  previousState: ProfileActionState,
  formData: FormData
): Promise<ProfileActionState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const displayName = (formData.get("displayName") as string)?.trim();

  if (!displayName) {
    return {
      error: "Please enter a display name.",
      success: null,
    };
  }

  if (displayName.length < 2 || displayName.length > 50) {
    return {
      error: "Display name must be between 2 and 50 characters.",
      success: null,
    };
  }

  // Update main profile
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
    })
    .eq("id", user.id);

  if (profileError) {
    return {
      error: "Could not update your profile name.",
      success: null,
    };
  }

  // Update all claimed house-member records linked to this account
  const { error: memberError } = await supabase
    .from("house_members")
    .update({
      display_name: displayName,
    })
    .eq("user_id", user.id);

  if (memberError) {
    return {
      error: "Your profile was updated, but your house name could not be updated.",
      success: null,
    };
  }

  revalidatePath("/dashboard");

  return {
    error: null,
    success: "Display name updated.",
  };
}

export type PasswordActionState = {
  error: string | null;
  success: string | null;
};

export async function updatePassword(
  previousState: PasswordActionState,
  formData: FormData
): Promise<PasswordActionState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const password = (formData.get("password") as string) || "";
  const confirmPassword = (formData.get("confirmPassword") as string) || "";

  if (!password || !confirmPassword) {
    return {
      error: "Please complete both password fields.",
      success: null,
    };
  }

  if (password.length < 8) {
    return {
      error: "Password must be at least 8 characters.",
      success: null,
    };
  }

  if (password !== confirmPassword) {
    return {
      error: "Passwords do not match.",
      success: null,
    };
  }

  const { error } = await supabase.auth.updateUser({
    password,
  });

  if (error) {
    return {
      error: error.message || "Could not change your password.",
      success: null,
    };
  }

  return {
    error: null,
    success: "Password changed successfully.",
  };
}