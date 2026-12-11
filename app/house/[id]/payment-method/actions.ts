"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { consumeRateLimit } from "@/lib/rate-limit";

export type PaymentMethodState = {
  error: string | null;
};


export async function deletePaymentMethod(
  houseId: string,
  memberId: string,
  methodId: string
) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: member } = await supabase
    .from("house_members")
    .select("id, house_id, user_id")
    .eq("id", memberId)
    .eq("house_id", houseId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member) {
    throw new Error(
      "You can only manage your own payment methods."
    );
  }

  const { data: method } = await supabase
    .from("member_payment_methods")
    .select("id, qr_path")
    .eq("id", methodId)
    .eq("house_member_id", memberId)
    .eq("created_by", user.id)
    .maybeSingle();

  if (!method) {
    throw new Error(
      "Payment method not found."
    );
  }

  const { error: deleteError } = await supabase
    .from("member_payment_methods")
    .delete()
    .eq("id", method.id);

  if (deleteError) {
    throw new Error(
      deleteError.message ||
        "Could not delete payment method."
    );
  }

  if (method.qr_path) {
    await supabase.storage
      .from("payment-qrs")
      .remove([method.qr_path]);
  }

  revalidatePath(`/house/${houseId}`);
  revalidatePath(`/house/${houseId}/balances`);
  revalidatePath(`/house/${houseId}/payment-method`);
}

export async function savePaymentMethod(
  houseId: string,
  memberId: string,
  previousState: PaymentMethodState,
  formData: FormData
): Promise<PaymentMethodState> {
  const supabase = await createClient();
  

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const provider = formData.get("provider") as string;
  const qrFile = formData.get("qr") as File | null;

  if (
    !["duitnow", "maybank", "tng", "other"].includes(provider)
  ) {
    return {
      error: "Invalid payment provider.",
    };
  }

  

  // =========================================
  // VERIFY MEMBER BELONGS TO CURRENT USER
  // =========================================

  const { data: member } = await supabase
    .from("house_members")
    .select("id, house_id, user_id")
    .eq("id", memberId)
    .eq("house_id", houseId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member) {
    return {
      error: "You can only manage your own payment QR.",
    };
  }

  // =========================================
  // EXISTING METHOD FOR THIS PROVIDER
  // =========================================

  const { data: existingMethod } = await supabase
    .from("member_payment_methods")
    .select("id, provider, qr_path")
    .eq("house_member_id", memberId)
    .eq("provider", provider)
    .maybeSingle();

  let finalQrPath = existingMethod?.qr_path || null;
  let newlyUploadedPath: string | null = null;

  // =========================================
  // UPLOAD NEW QR IF PROVIDED
  // =========================================

  if (qrFile && qrFile.size > 0) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ];

    if (!allowedTypes.includes(qrFile.type)) {
      return {
        error:
          "QR image must be JPG, PNG, WEBP, HEIC or HEIF.",
      };
    }

    const maxSize = 10 * 1024 * 1024;

    if (qrFile.size > maxSize) {
      return {
        error: "QR image must be smaller than 10 MB.",
      };
    }

    const uploadLimit =
      await consumeRateLimit(
        supabase,
        "upload"
      );

    if (!uploadLimit.allowed) {
      return {
        error:
          uploadLimit.message,
      };
    }

    const extension =
      qrFile.name.split(".").pop()?.toLowerCase() || "jpg";

    newlyUploadedPath =
      `${user.id}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-qrs")
      .upload(newlyUploadedPath, qrFile, {
        cacheControl: "3600",
        upsert: false,
        contentType: qrFile.type,
      });

    if (uploadError) {
      return {
        error:
          uploadError.message || "Could not upload QR image.",
      };
    }

    finalQrPath = newlyUploadedPath;
  }

  // =========================================
  // REQUIRE QR FOR NEW PROVIDER
  // =========================================

  if (!finalQrPath) {
    return {
      error: `Please upload a QR image for ${provider}.`,
    };
  }

  // =========================================
  // SAVE / UPDATE THIS PROVIDER
  // =========================================

  if (existingMethod) {
    const { error: updateError } = await supabase
      .from("member_payment_methods")
      .update({
        qr_path: finalQrPath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingMethod.id);

    if (updateError) {
      if (newlyUploadedPath) {
        await supabase.storage
          .from("payment-qrs")
          .remove([newlyUploadedPath]);
      }

      return {
        error:
          updateError.message ||
          "Could not update payment QR.",
      };
    }
  } else {
    const { error: insertError } = await supabase
      .from("member_payment_methods")
      .insert({
        house_member_id: memberId,
        provider,
        qr_path: finalQrPath,
        created_by: user.id,
      });

    if (insertError) {
      if (newlyUploadedPath) {
        await supabase.storage
          .from("payment-qrs")
          .remove([newlyUploadedPath]);
      }

      return {
        error:
          insertError.message ||
          "Could not save payment QR.",
      };
    }
  }

  // =========================================
  // REMOVE OLD QR AFTER SUCCESSFUL REPLACEMENT
  // =========================================

  if (
    newlyUploadedPath &&
    existingMethod?.qr_path &&
    newlyUploadedPath !== existingMethod.qr_path
  ) {
    await supabase.storage
      .from("payment-qrs")
      .remove([existingMethod.qr_path]);
  }

  // =========================================
  // REFRESH
  // =========================================

  revalidatePath(`/house/${houseId}`);
  revalidatePath(`/house/${houseId}/balances`);
  revalidatePath(`/house/${houseId}/payment-method`);

  redirect(`/house/${houseId}/payment-method`);
}