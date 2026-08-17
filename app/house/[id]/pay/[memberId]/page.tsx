import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../../bottom-nav";

function providerLabel(provider: string) {
  if (provider === "duitnow") return "DuitNow";
  if (provider === "maybank") return "Maybank";
  if (provider === "tng") return "Touch 'n Go";
  return "Other";
}

function money(amount: number) {
  return `RM ${Math.abs(amount).toFixed(2)}`;
}

function initials(name: string) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default async function PayMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
    memberId: string;
  }>;
  searchParams: Promise<{
    amount?: string;
  }>;
}) {
  const { id, memberId } = await params;
  const query = await searchParams;

  const supabase = await createClient();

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

  const { data: house } = await supabase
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

  const { data: currentMember } = await supabase
    .from("house_members")
    .select("id, display_name")
    .eq("house_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // RECEIVER
  // =========================================

  const { data: receiver } = await supabase
    .from("house_members")
    .select("id, display_name")
    .eq("id", memberId)
    .eq("house_id", id)
    .maybeSingle();

  if (!receiver) {
    redirect(`/house/${id}/balances`);
  }

  if (receiver.id === currentMember.id) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // PAYMENT METHOD
  // =========================================

  const { data: paymentMethod } = await supabase
    .from("member_payment_methods")
    .select(
      `
      provider,
      qr_path
      `
    )
    .eq("house_member_id", receiver.id)
    .maybeSingle();

  if (!paymentMethod) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // SIGNED QR
  // =========================================

  const { data: signedData } = await supabase.storage
    .from("payment-qrs")
    .createSignedUrl(
      paymentMethod.qr_path,
      60 * 10
    );

  const qrUrl = signedData?.signedUrl || null;

  if (!qrUrl) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // AMOUNT
  // =========================================

  const parsedAmount = Number(query.amount);

  const amount =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? parsedAmount
      : null;

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/balances`}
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
            Pay {receiver.display_name}
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Scan their payment QR, complete the transfer, then record it in HouseSplit.
          </p>
        </header>

        {/* AMOUNT */}

        {amount && (
          <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs text-[var(--text-muted)]">
              Amount to pay
            </p>

            <p
              className="mt-1 text-[32px] font-semibold tracking-[-0.04em] text-[var(--danger)]"
              style={{
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {money(amount)}
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Current amount you selected to repay.
            </p>
          </section>
        )}

        {/* RECEIVER + QR */}

        <section className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
              {initials(receiver.display_name)}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {receiver.display_name}
              </p>

              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {providerLabel(paymentMethod.provider)}
              </p>
            </div>

            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1 text-[10px] font-medium text-[var(--text-muted)]">
              Payment QR
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-[16px] bg-white p-4">
            <img
              src={qrUrl}
              alt={`${receiver.display_name} payment QR`}
              className="mx-auto w-full max-w-sm object-contain"
            />
          </div>

          <p className="mt-4 text-center text-xs leading-5 text-[var(--text-muted)]">
            Scan this QR using your banking or e-wallet app.
          </p>
        </section>

        {/* WARNING */}

        <section className="mt-5 rounded-[14px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-3.5">
          <p className="text-xs leading-5 text-[var(--warning)]">
            HouseSplit cannot confirm the bank transfer automatically.
            Only record the payment after the transfer succeeds.
          </p>
        </section>

        {/* ACTIONS */}

        <div className="mt-6 grid grid-cols-2 gap-2">
          <Link
            href={`/house/${id}/balances`}
            className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </Link>

          <Link
            href={`/house/${id}/settlements/new?from=${currentMember.id}&to=${receiver.id}${
              amount ? `&amount=${amount}` : ""
            }`}
            className="rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
          >
            I&apos;ve paid
          </Link>
        </div>

        <BottomNav houseId={id} />
      </div>
    </main>
  );
}