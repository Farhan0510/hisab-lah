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
  } =
    await supabase.auth.getUser();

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
  } =
    await supabase
      .from("house_members")
      .select("id")
      .eq(
        "house_id",
        houseId
      )
      .eq(
        "user_id",
        user.id
      )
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
  } =
    await supabase
      .from("house_categories")
      .insert({
        house_id:
          houseId,

        name,

        emoji:
          emoji || "📦",

        created_by:
          user.id,
      });

  if (error) {
    if (
      error.code ===
      "23505"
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

  revalidatePath(
    `/house/${houseId}/recurring/new`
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
  } =
    await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "You must be signed in.",
    };
  }

  // =========================================
  // VERIFY HOUSE MEMBERSHIP
  // =========================================

  const {
    data: membership,
  } =
    await supabase
      .from("house_members")
      .select("id")
      .eq(
        "house_id",
        houseId
      )
      .eq(
        "user_id",
        user.id
      )
      .maybeSingle();

  if (!membership) {
    return {
      error:
        "You are not a member of this house.",
    };
  }

  // =========================================
  // LOAD CATEGORY
  // =========================================

  const {
    data: category,
    error:
      categoryError,
  } =
    await supabase
      .from("house_categories")
      .select(
        `
        id,
        name
        `
      )
      .eq(
        "id",
        categoryId
      )
      .eq(
        "house_id",
        houseId
      )
      .maybeSingle();

  if (
    categoryError ||
    !category
  ) {
    return {
      error:
        "Category not found.",
    };
  }

  // =========================================
  // CHECK EXPENSE USAGE
  // =========================================

  const {
    count:
      expenseCount,
    error:
      expenseCheckError,
  } =
    await supabase
      .from("expenses")
      .select(
        "id",
        {
          count:
            "exact",
          head:
            true,
        }
      )
      .eq(
        "house_id",
        houseId
      )
      .ilike(
        "category",
        category.name
      );

  if (
    expenseCheckError
  ) {
    console.error(
      "Category expense usage check error:",
      expenseCheckError
    );

    return {
      error:
        "Could not check whether this category is in use.",
    };
  }

  // =========================================
  // CHECK RECURRING BILL USAGE
  // =========================================

  const {
    count:
      recurringCount,
    error:
      recurringCheckError,
  } =
    await supabase
      .from(
        "recurring_bills"
      )
      .select(
        "id",
        {
          count:
            "exact",
          head:
            true,
        }
      )
      .eq(
        "house_id",
        houseId
      )
      .ilike(
        "category",
        category.name
      );

  if (
    recurringCheckError
  ) {
    console.error(
      "Category recurring usage check error:",
      recurringCheckError
    );

    return {
      error:
        "Could not check whether this category is in use.",
    };
  }

  const totalUsage =
    (expenseCount ?? 0) +
    (recurringCount ?? 0);

  if (
    totalUsage > 0
  ) {
    return {
      error:
        `This category is still used by ${totalUsage} expense or recurring bill record${totalUsage === 1 ? "" : "s"}. Change those records first, then delete the category.`,
    };
  }

  // =========================================
  // DELETE CATEGORY
  // =========================================

  const {
    error:
      deleteError,
  } =
    await supabase
      .from("house_categories")
      .delete()
      .eq(
        "id",
        categoryId
      )
      .eq(
        "house_id",
        houseId
      );

  if (
    deleteError
  ) {
    console.error(
      "Delete category error:",
      deleteError
    );

    return {
      error:
        "Could not delete category.",
    };
  }

  revalidatePath(
    `/house/${houseId}/settings/categories`
  );

  revalidatePath(
    `/house/${houseId}/expenses/new`
  );

  revalidatePath(
    `/house/${houseId}/recurring/new`
  );

  return {
    error: null,
  };
}