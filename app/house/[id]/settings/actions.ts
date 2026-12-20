"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import { generateInviteCode } from "@/lib/invite-code";
import { consumeRateLimit } from "@/lib/rate-limit";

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
    .upsert(
      {
        id: user.id,
        display_name: displayName,
      },
      {
        onConflict: "id",
      }
    );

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

  const uploadLimit =
    await consumeRateLimit(
      supabase,
      "upload"
    );

  if (!uploadLimit.allowed) {
    return {
      error:
        uploadLimit.message,
      success: null,
    };
  }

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
  .upsert(
    {
      id: user.id,
      avatar_url: avatarPath,
    },
    {
      onConflict: "id",
    }
  );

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

  const rateLimit =
    await consumeRateLimit(
      supabase,
      "password_change"
    );

  if (!rateLimit.allowed) {
    return {
      error:
        rateLimit.message,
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


// =========================================
// LEAVE HOUSE
// =========================================

export async function leaveHouse(
  houseId: string
): Promise<{ error: string } | undefined> {
  const supabase =
    await createClient();

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // MEMBERSHIP
  // =========================================

  const {
    data: membership,
    error: membershipError,
  } = await supabase
    .from("house_members")
    .select(
      `
      id,
      role,
      display_name
      `
    )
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
    return { error: "House membership not found." };
  }

  if (
    membership.role ===
    "owner"
  ) {
    return { error: "The house owner cannot leave. Delete the house instead." };
  }

  // =========================================
  // AUDIT BEFORE UNLINK
  //
  // Important: write this while the user is
  // still a member of the house.
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId:
      user.id,

    action:
      "delete",

    entityType:
      "house_member",

    entityId:
      membership.id,

    description:
      `${membership.display_name} left the house.`,

    metadata: {
      displayName:
        membership.display_name,

      memberId:
        membership.id,

      reason:
        "left_house",

      preservedHistory:
        true,
    },
  });

  // =========================================
  // UNLINK MEMBER
  //
  // Keep the member row so old expenses,
  // splits and balances remain valid.
  // =========================================

  const {
    data: updatedMember,
    error,
  } = await supabase
    .from("house_members")
    .update({
      user_id:
        null,
    })
    .eq(
      "id",
      membership.id
    )
    .eq(
      "user_id",
      user.id
    )
    .select("id")
    .maybeSingle();

  if (
    error ||
    !updatedMember
  ) {
    console.error(
      "Leave house error:",
      error
    );

    return { error: "Could not leave the house." };
  }

  revalidatePath(
    "/dashboard"
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );

  revalidatePath(
    `/house/${houseId}/settings`
  );

  redirect(
    "/dashboard"
  );
}

// =========================================
// DELETE HOUSE
// =========================================

export async function deleteHouse(
  houseId: string
): Promise<{ error: string } | undefined> {
  const supabase =
    await createClient();

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE / PERMISSION
  // =========================================

  const {
    data: house,
    error: houseError,
  } = await supabase
    .from("houses")
    .select(
      `
      id,
      name,
      created_by
      `
    )
    .eq("id", houseId)
    .maybeSingle();

  if (
    houseError ||
    !house
  ) {
    return { error: "House not found." };
  }

  if (
    house.created_by !==
    user.id
  ) {
    return { error: "Only the house owner can delete this house." };
  }

  // =========================================
  // DELETE HOUSE ATOMICALLY
  // =========================================

  const {
    error: deleteError,
  } = await supabase.rpc(
    "delete_house_completely",
    {
      p_house_id:
        houseId,
    }
  );

  if (deleteError) {
    console.error(
      "Delete house RPC error:",
      deleteError
    );

    return { error: "Could not delete the house." };
  }

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    "/dashboard"
  );

  redirect(
    "/dashboard"
  );
}

// =========================================
// REGENERATE INVITE CODE
// =========================================

export async function regenerateInviteCode(
  houseId: string
): Promise<{ error: string } | undefined> {
  const supabase =
    await createClient();

  const {
    data: { user },
  } =
    await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE / PERMISSION
  // =========================================

  const {
    data: house,
    error: houseError,
  } = await supabase
    .from("houses")
    .select(
      `
      id,
      name,
      created_by
      `
    )
    .eq(
      "id",
      houseId
    )
    .maybeSingle();

  if (
    houseError ||
    !house
  ) {
    return { error: "House not found." };
  }

  if (
    house.created_by !==
    user.id
  ) {
    return { error: "Only the house owner can regenerate the invite code." };
  }

  // =========================================
  // GENERATE UNIQUE CODE
  // =========================================

  let updatedHouse:
    | {
        id: string;
        invite_code: string;
      }
    | null = null;

  let lastError:
    | { code?: string; message?: string }
    | null = null;

  for (
    let attempt = 0;
    attempt < 5;
    attempt++
  ) {
    const newCode =
      generateInviteCode();

    const {
      data,
      error,
    } = await supabase
      .from("houses")
      .update({
        invite_code:
          newCode,
      })
      .eq(
        "id",
        houseId
      )
      .eq(
        "created_by",
        user.id
      )
      .select(
        `
        id,
        invite_code
        `
      )
      .maybeSingle();

    if (
      !error &&
      data
    ) {
      updatedHouse =
        data;

      break;
    }

    lastError =
      error;

    // 23505 = unique constraint collision.
    // Generate another code and retry.
    if (
      error?.code !==
      "23505"
    ) {
      break;
    }
  }

  if (!updatedHouse) {
    console.error(
      "Invite regeneration error:",
      lastError
    );

    return { error: "Could not regenerate invite code." };
  }

  // =========================================
  // AUDIT LOG
  //
  // Do not store the actual old/new invite
  // codes inside the audit log.
  // =========================================

  await writeAuditLog({
    supabase,
    houseId,
    userId:
      user.id,

    action:
      "update",

    entityType:
      "house",

    entityId:
      houseId,

    description:
      `Regenerated the invite code for "${house.name}".`,

    metadata: {
      inviteCodeRegenerated:
        true,
    },
  });

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(
    `/house/${houseId}/settings`
  );

  revalidatePath(
    `/house/${houseId}/activity`
  );
}