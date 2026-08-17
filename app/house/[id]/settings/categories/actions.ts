"use server";

import {
  revalidatePath,
} from "next/cache";

import { createClient } from "@/lib/supabase/server";

type CategoryActionState = {
  error: string | null;
  success: string | null;
};

export async function createCategory(
  houseId: string,
  _previousState: CategoryActionState,
  formData: FormData
): Promise<CategoryActionState> {
  const supabase =
    await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "You must be signed in.",
      success: null,
    };
  }

  const name = String(
    formData.get("name") || ""
  ).trim();

  const emoji = String(
    formData.get("emoji") || "📦"
  ).trim();

  if (!name) {
    return {
      error:
        "Enter a category name.",
      success: null,
    };
  }

  if (name.length > 40) {
    return {
      error:
        "Category name is too long.",
      success: null,
    };
  }

  const {
    data: membership,
  } = await supabase
    .from("house_members")
    .select("id")
    .eq("house_id", houseId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) {
    return {
      error:
        "You are not a member of this house.",
      success: null,
    };
  }

  const {
    error,
  } = await supabase
    .from("house_categories")
    .insert({
      house_id: houseId,
      name,
      emoji:
        emoji || "📦",
      created_by:
        user.id,
    });

  if (error) {
    if (
      error.code === "23505"
    ) {
      return {
        error:
          "That category already exists.",
        success: null,
      };
    }

    console.error(
      "Create category error:",
      error
    );

    return {
      error:
        "Could not add category.",
      success: null,
    };
  }

  revalidatePath(
    `/house/${houseId}/settings/categories`
  );

  revalidatePath(
    `/house/${houseId}/expenses/new`
  );

  return {
    error: null,
    success:
      "Category added.",
  };
}

export async function deleteCategory(
  houseId: string,
  categoryId: string
) {
  const supabase =
    await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  const { error } =
    await supabase
      .from("house_categories")
      .delete()
      .eq("id", categoryId)
      .eq("house_id", houseId);

  if (error) {
    console.error(
      "Delete category error:",
      error
    );

    return;
  }

  revalidatePath(
    `/house/${houseId}/settings/categories`
  );

  revalidatePath(
    `/house/${houseId}/expenses/new`
  );
}