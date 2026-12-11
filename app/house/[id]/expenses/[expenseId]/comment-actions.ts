"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { consumeRateLimit } from "@/lib/rate-limit";

export type CommentActionState = {
  error: string | null;
};

export async function addExpenseComment(
  houseId: string,
  expenseId: string,
  previousState: CommentActionState,
  formData: FormData
): Promise<CommentActionState> {
  const supabase =
    await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error: "You must be logged in.",
    };
  }

  const comment = String(
    formData.get("comment") || ""
  ).trim();

  if (!comment) {
    return {
      error: "Write a comment first.",
    };
  }

  if (comment.length > 500) {
    return {
      error:
        "Comment must be under 500 characters.",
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
    };
  }

  const rateLimit =
    await consumeRateLimit(
      supabase,
      "comment"
    );

  if (!rateLimit.allowed) {
    return {
      error:
        rateLimit.message,
    };
  }

  const {
    data: expense,
  } = await supabase
    .from("expenses")
    .select("id")
    .eq("id", expenseId)
    .eq("house_id", houseId)
    .maybeSingle();

  if (!expense) {
    return {
      error: "Expense not found.",
    };
  }

  const { error } =
    await supabase
      .from("expense_comments")
      .insert({
        expense_id: expenseId,
        house_id: houseId,
        user_id: user.id,
        comment,
      });

  if (error) {
    console.error(
      "Add expense comment error:",
      error
    );

    return {
      error:
        "Could not add comment.",
    };
  }

  revalidatePath(
    `/house/${houseId}/expenses/${expenseId}`
  );

  return {
    error: null,
  };
}

export async function deleteExpenseComment(
  houseId: string,
  expenseId: string,
  commentId: string
) {
  const supabase =
    await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "You must be logged in.",
    };
  }

  const {
    data: house,
  } = await supabase
    .from("houses")
    .select("created_by")
    .eq("id", houseId)
    .maybeSingle();

  if (!house) {
    return {
      error:
        "House not found.",
    };
  }

  const {
    data: comment,
  } = await supabase
    .from("expense_comments")
    .select(
      `
      id,
      user_id
      `
    )
    .eq("id", commentId)
    .eq("house_id", houseId)
    .eq("expense_id", expenseId)
    .maybeSingle();

  if (!comment) {
    return {
      error:
        "Comment not found.",
    };
  }

  const canDelete =
    comment.user_id === user.id ||
    house.created_by === user.id;

  if (!canDelete) {
    return {
      error:
        "You cannot delete this comment.",
    };
  }

  const { error } =
    await supabase
      .from("expense_comments")
      .delete()
      .eq("id", commentId);

  if (error) {
    return {
      error:
        "Could not delete comment.",
    };
  }

  revalidatePath(
    `/house/${houseId}/expenses/${expenseId}`
  );

  return {
    error: null,
  };
}