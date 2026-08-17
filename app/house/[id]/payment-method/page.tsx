import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import PaymentMethodForm from "./payment-method-form";
import BottomNav from "../bottom-nav";

export default async function PaymentMethodPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase =
    await createClient();

  // =========================================
  // USER
  // =========================================

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE
  // =========================================

  const { data: house } =
    await supabase
      .from("houses")
      .select("id, name")
      .eq("id", id)
      .single();

  if (!house) {
    redirect("/dashboard");
  }

  // =========================================
  // CURRENT MEMBER
  // =========================================

  const {
    data: currentMember,
  } = await supabase
    .from("house_members")
    .select(
      "id, display_name"
    )
    .eq("house_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // CURRENT PAYMENT METHOD
  // =========================================

  const {
    data: paymentMethod,
  } = await supabase
    .from(
      "member_payment_methods"
    )
    .select(
      `
      id,
      provider,
      qr_path
      `
    )
    .eq(
      "house_member_id",
      currentMember.id
    )
    .maybeSingle();

  // =========================================
  // SIGNED QR URL
  // =========================================

  let qrSignedUrl:
    | string
    | null = null;

  if (
    paymentMethod?.qr_path
  ) {
    const { data } =
      await supabase.storage
        .from(
          "payment-qrs"
        )
        .createSignedUrl(
          paymentMethod.qr_path,
          60 * 10
        );

    if (data?.signedUrl) {
      qrSignedUrl =
        data.signedUrl;
    }
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/settings`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Payment QR
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Add the QR roommates should use when paying you back.
          </p>
        </header>

        {/* PROFILE */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">
            Payment profile for
          </p>

          <p className="mt-1 text-sm font-semibold">
            {
              currentMember.display_name
            }
          </p>
        </section>

        {/* FORM */}

        <PaymentMethodForm
          houseId={id}
          memberId={
            currentMember.id
          }
          existingMethod={
            paymentMethod
          }
          qrSignedUrl={
            qrSignedUrl
          }
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}