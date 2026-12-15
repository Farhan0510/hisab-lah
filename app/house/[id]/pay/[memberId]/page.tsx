import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { loadHouseDebts } from "@/lib/house-debts";
import { signPrivateUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../../bottom-nav";

function providerLabel(provider: string) {
  if (provider === "duitnow") return "DuitNow";
  if (provider === "maybank") return "Maybank";
  if (provider === "tng") return "Touch 'n Go";
  return "Other";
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

type PaymentMethod = {
  id: string;
  provider: string;
  qr_path: string;
};

type PaymentMethodWithUrl = PaymentMethod & {
  qrUrl: string | null;
};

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
    provider?: string;
  }>;
}) {
  const { id, memberId } = await params;
  const query = await searchParams;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user. The payment methods are
  // only used after the receiver is confirmed to
  // belong to this house.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    {
      data: paymentMethodsData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, base_currency")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select("id, display_name, user_id")
      .eq("house_id", id),

    supabase
      .from("member_payment_methods")
      .select(
        `
        id,
        provider,
        qr_path
        `
      )
      .eq("house_member_id", memberId)
      .order("created_at", {
        ascending: true,
      }),
  ]);

  // =========================================
  // USER
  // =========================================

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE
  // =========================================

  if (!house) {
    redirect("/dashboard");
  }

  const money = (amount: number) =>
    formatMoney(amount, house.base_currency, { absolute: true });

  const members = membersData ?? [];

  // =========================================
  // CURRENT MEMBER
  // =========================================

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember = members.find(
    (member) => member.user_id === user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // RECEIVER
  // =========================================

  const receiver = members.find(
    (member) => member.id === memberId
  );

  if (!receiver) {
    redirect(`/house/${id}/balances`);
  }

  if (receiver.id === currentMember.id) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // PAYMENT METHODS
  // =========================================

  const paymentMethods =
    (paymentMethodsData ?? []) as PaymentMethod[];

  if (paymentMethods.length === 0) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // SIGNED QR URLS
  // =========================================

  const paymentMethodsWithUrls:
    PaymentMethodWithUrl[] =
    await signPrivateUrls(
      supabase,
      "payment-qrs",
      paymentMethods.map(
        (method) => method.qr_path
      ),
      60 * 10
    ).then((signed) =>
      paymentMethods.map(
        (method) => ({
          ...method,
          qrUrl:
            signed.get(
              method.qr_path
            ) ?? null,
        })
      )
    );

  const usableMethods =
    paymentMethodsWithUrls.filter(
      (method) => method.qrUrl
    );

  if (usableMethods.length === 0) {
    redirect(`/house/${id}/balances`);
  }

  // =========================================
  // SELECTED PROVIDER
  // =========================================

  const requestedProvider =
    query.provider?.toLowerCase();

  const selectedMethod =
    usableMethods.find(
      (method) =>
        method.provider ===
        requestedProvider
    ) ?? usableMethods[0];

  // =========================================
  // AMOUNT
  // =========================================

  // The most you can still pay this person: the
  // current debt (direct or simplified, per the house
  // setting) minus payments waiting for confirmation.
  const houseDebts =
    await loadHouseDebts(supabase, id);

  if (!houseDebts) {
    redirect(`/house/${id}/balances`);
  }

  const maxAmount =
    houseDebts.remainingDebt(
      currentMember.id,
      receiver.id
    );

  const parsedAmount = Number(query.amount);

  const requestedAmount =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0
      ? Math.round(parsedAmount * 100) / 100
      : null;

  const noDebt = maxAmount <= 0;

  // Suggested amount is the full remaining debt.
  const amount = noDebt
    ? null
    : Math.min(
        requestedAmount ?? maxAmount,
        maxAmount
      );

  const wasReduced =
    requestedAmount !== null &&
    requestedAmount > maxAmount &&
    !noDebt;

  const basePayUrl =
    `/house/${id}/pay/${memberId}`;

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
            Choose a payment method, scan the QR, complete the transfer,
            then record it in Hisab Lah.
          </p>
        </header>

        {/* NO DEBT */}

        {noDebt && (
          <>
            <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-sm font-semibold">
                Nothing to pay {receiver.display_name} right now
              </p>

              <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                You do not owe {receiver.display_name} anything at the moment, or any payment you sent is already waiting for confirmation.
              </p>
            </section>

            <Link
              href={`/house/${id}/balances`}
              className="mt-6 block rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
            >
              Back to balances
            </Link>

            <BottomNav houseId={id} />
          </>
        )}

        {!noDebt && (
          <>
        {/* AMOUNT */}

        {amount && (
          <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
            <p className="text-xs text-[var(--text-muted)]">
              Amount to pay
            </p>

            <p
              className="mt-1 text-[32px] font-semibold tracking-[-0.04em] text-[var(--danger)]"
              style={{
                fontVariantNumeric:
                  "tabular-nums",
              }}
            >
              {money(amount)}
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {wasReduced
                ? `Reduced to the most you currently owe ${receiver.display_name}.`
                : amount === maxAmount
                ? `This is everything you currently owe ${receiver.display_name}.`
                : `You currently owe ${receiver.display_name} ${money(maxAmount)} in total.`}
            </p>

            {amount !== maxAmount && (
              <Link
                href={`${basePayUrl}?${
                  query.provider
                    ? `provider=${encodeURIComponent(
                        query.provider
                      )}&`
                    : ""
                }amount=${maxAmount}`}
                className="mt-3 inline-block text-xs font-semibold text-[var(--accent)]"
              >
                Pay the full {money(maxAmount)}
              </Link>
            )}
          </section>
        )}

        {/* PAYMENT METHOD SELECTOR */}

        {usableMethods.length > 1 && (
          <section className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-sm font-semibold">
              Payment method
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Choose how you want to pay.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {usableMethods.map(
                (method) => {
                  const selected =
                    method.id ===
                    selectedMethod.id;

                  const href =
                    `${basePayUrl}?provider=${encodeURIComponent(
                      method.provider
                    )}${
                      amount
                        ? `&amount=${encodeURIComponent(
                            String(amount)
                          )}`
                        : ""
                    }`;

                  return (
                    <Link
                      key={method.id}
                      href={href}
                      className={`rounded-[14px] border px-3 py-3 text-center text-sm font-semibold transition ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      {providerLabel(
                        method.provider
                      )}
                    </Link>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* RECEIVER + QR */}

        <section className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
              {initials(
                receiver.display_name
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {
                  receiver.display_name
                }
              </p>

              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {providerLabel(
                  selectedMethod.provider
                )}
              </p>
            </div>

            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1 text-[10px] font-medium text-[var(--text-muted)]">
              Payment QR
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-[16px] bg-white p-4">
            <img
              src={
                selectedMethod.qrUrl!
              }
              alt={`${receiver.display_name} ${providerLabel(
                selectedMethod.provider
              )} payment QR`}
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
            Hisab Lah cannot confirm the bank transfer automatically.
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
              amount
                ? `&amount=${amount}`
                : ""
            }`}
            className="rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
          >
            I&apos;ve paid
          </Link>
        </div>

          </>
        )}

        {!noDebt && <BottomNav houseId={id} />}
      </div>
    </main>
  );
}