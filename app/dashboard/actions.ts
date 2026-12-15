"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { generateInviteCode } from "@/lib/invite-code";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  DEFAULT_CURRENCY,
  isSupportedCurrency,
} from "@/lib/currency";


export async function createHouse(formData: FormData) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const houseName = (formData.get("houseName") as string)?.trim();

  if (!houseName) {
    redirect("/dashboard?error=Please enter a house name");
  }

  const baseCurrencyInput = String(
    formData.get("baseCurrency") || DEFAULT_CURRENCY
  );

  if (!isSupportedCurrency(baseCurrencyInput)) {
    redirect(
      "/dashboard?error=Please choose a supported currency"
    );
  }

  const rateLimit = await consumeRateLimit(
    supabase,
    "house_create"
  );

  if (!rateLimit.allowed) {
    redirect(
      `/dashboard?error=${encodeURIComponent(
        rateLimit.message || "Too many houses created."
      )}`
    );
  }

  const inviteCode = generateInviteCode();

  const { data: house, error: houseError } = await supabase
    .from("houses")
    .insert({
      name: houseName,
      invite_code: inviteCode,
      created_by: user.id,
      base_currency: baseCurrencyInput,
    })
    .select()
    .single();

  if (houseError || !house) {
    redirect(
      `/dashboard?error=${encodeURIComponent(
        houseError?.message || "Could not create house"
      )}`
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .single();

  const ownerName =
    profile?.display_name ||
    user.user_metadata?.display_name ||
    user.email ||
    "Owner";

  const { error: memberError } = await supabase
    .from("house_members")
    .insert({
      house_id: house.id,
      user_id: user.id,
      display_name: ownerName,
      role: "owner",
    });

  if (memberError) {
    redirect(
      `/dashboard?error=${encodeURIComponent(memberError.message)}`
    );
  }

  redirect(`/house/${house.id}`);
}