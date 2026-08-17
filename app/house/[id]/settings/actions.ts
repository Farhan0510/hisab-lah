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

// =========================================
// DISPLAY NAME
// =========================================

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

  const displayName = (
    formData.get("displayName") as string
  )?.trim();

  if (!displayName) {
    return {
      error: "Please enter a display name.",
      success: null,
    };
  }

  if (
    displayName.length < 2 ||
    displayName.length > 50
  ) {
    return {
      error:
        "Display name must be between 2 and 50 characters.",
      success: null,
    };
  }

  const { error: profileError } =
    await supabase
      .from("profiles")
      .update({
        display_name: displayName,
      })
      .eq("id", user.id);

  if (profileError) {
    return {
      error:
        "Could not update your profile name.",
      success: null,
    };
  }

  const { error: memberError } =
    await supabase
      .from("house_members")
      .update({
        display_name: displayName,
      })
      .eq("user_id", user.id);

  if (memberError) {
    return {
      error:
        "Your profile was updated, but your house name could not be updated.",
      success: null,
    };
  }

  revalidatePath("/dashboard");

  return {
    error: null,
    success:
      "Display name updated.",
  };
}

// =========================================
// AVATAR
// =========================================

export async function updateAvatar(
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

  const avatarFile =
    formData.get("avatar") as File | null;

  if (
    !avatarFile ||
    avatarFile.size <= 0
  ) {
    return {
      error:
        "Choose a profile photo first.",
      success: null,
    };
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
  ];

  if (
    !allowedTypes.includes(
      avatarFile.type
    )
  ) {
    return {
      error:
        "Profile photo must be an image.",
      success: null,
    };
  }

  if (
    avatarFile.size >
    10 * 1024 * 1024
  ) {
    return {
      error:
        "Profile photo must be under 10 MB.",
      success: null,
    };
  }

  const {
    data: profile,
    error: profileLoadError,
  } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (profileLoadError) {
    return {
      error:
        "Could not load your current profile.",
      success: null,
    };
  }

  const oldAvatarPath =
    profile?.avatar_url || null;

  const extension =
    avatarFile.name
      .split(".")
      .pop()
      ?.toLowerCase() ||
    "jpg";

  const avatarPath =
    `${user.id}/${Date.now()}.${extension}`;

  const {
    error: uploadError,
  } = await supabase.storage
    .from("avatars")
    .upload(
      avatarPath,
      avatarFile,
      {
        contentType:
          avatarFile.type,
        upsert: false,
      }
    );

  if (uploadError) {
    console.error(
      "Avatar upload error:",
      uploadError
    );

    return {
      error:
        "Could not upload your profile photo.",
      success: null,
    };
  }

  const {
    error: updateError,
  } = await supabase
    .from("profiles")
    .update({
      avatar_url:
        avatarPath,
    })
    .eq("id", user.id);

  if (updateError) {
    await supabase.storage
      .from("avatars")
      .remove([
        avatarPath,
      ]);

    return {
      error:
        "Could not save your profile photo.",
      success: null,
    };
  }

  if (
    oldAvatarPath &&
    oldAvatarPath !==
      avatarPath
  ) {
    const {
      error:
        oldAvatarDeleteError,
    } = await supabase.storage
      .from("avatars")
      .remove([
        oldAvatarPath,
      ]);

    if (
      oldAvatarDeleteError
    ) {
      console.error(
        "Old avatar cleanup failed:",
        oldAvatarDeleteError
      );
    }
  }

  revalidatePath(
    "/dashboard"
  );

  return {
    error: null,
    success:
      "Profile photo updated.",
  };
}

// =========================================
// REMOVE AVATAR
// =========================================

export async function removeAvatar(): Promise<ProfileActionState> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const {
    data: profile,
    error: profileLoadError,
  } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileLoadError ||
    !profile
  ) {
    return {
      error:
        "Could not load your profile.",
      success: null,
    };
  }

  const oldAvatarPath =
    profile.avatar_url;

  const {
    error: updateError,
  } = await supabase
    .from("profiles")
    .update({
      avatar_url: null,
    })
    .eq("id", user.id);

  if (updateError) {
    return {
      error:
        "Could not remove your profile photo.",
      success: null,
    };
  }

  if (oldAvatarPath) {
    const {
      error: deleteError,
    } = await supabase.storage
      .from("avatars")
      .remove([
        oldAvatarPath,
      ]);

    if (deleteError) {
      console.error(
        "Avatar cleanup failed:",
        deleteError
      );
    }
  }

  revalidatePath(
    "/dashboard"
  );

  return {
    error: null,
    success:
      "Profile photo removed.",
  };
}

// =========================================
// PASSWORD
// =========================================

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

  const password =
    (formData.get("password") as string) ||
    "";

  const confirmPassword =
    (formData.get(
      "confirmPassword"
    ) as string) || "";

  if (
    !password ||
    !confirmPassword
  ) {
    return {
      error:
        "Please complete both password fields.",
      success: null,
    };
  }

  if (
    password.length < 8
  ) {
    return {
      error:
        "Password must be at least 8 characters.",
      success: null,
    };
  }

  if (
    password !==
    confirmPassword
  ) {
    return {
      error:
        "Passwords do not match.",
      success: null,
    };
  }

  const { error } =
    await supabase.auth.updateUser({
      password,
    });

  if (error) {
    return {
      error:
        error.message ||
        "Could not change your password.",
      success: null,
    };
  }

  return {
    error: null,
    success:
      "Password changed successfully.",
  };
}