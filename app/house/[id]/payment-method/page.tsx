import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import PaymentMethodForm from "./payment-method-form";
import { deletePaymentMethod } from "./actions";
import BottomNav from "../bottom-nav";
import DeletePaymentMethodButton from "./delete-payment-method-button";

type PaymentMethod = {
  id: string;
  provider: string;
  qr_path: string;
};

type PaymentMethodWithUrl = PaymentMethod & {
  qrSignedUrl: string | null;
};

export default async function PaymentMethodPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select("id, display_name, user_id")
      .eq("house_id", id),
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

  // =========================================
  // CURRENT MEMBER
  // =========================================

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember = (
    membersData ?? []
  ).find(
    (member) => member.user_id === user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // CURRENT PAYMENT METHODS
  // =========================================

  const {
    data: paymentMethodsData = [],
  } = await supabase
    .from("member_payment_methods")
    .select(
      `
      id,
      provider,
      qr_path
      `
    )
    .eq("house_member_id", currentMember.id)
    .order("created_at", {
      ascending: true,
    });

  const paymentMethods =
    paymentMethodsData as PaymentMethod[];

  // =========================================
  // SIGNED QR URLS
  // =========================================

  const paymentMethodsWithUrls:
    PaymentMethodWithUrl[] =
    await Promise.all(
      paymentMethods.map(
        async (method) => {
          const { data } =
            await supabase.storage
              .from("payment-qrs")
              .createSignedUrl(
                method.qr_path,
                60 * 10
              );

          return {
            ...method,
            qrSignedUrl:
              data?.signedUrl ?? null,
          };
        }
      )
    );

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
            Add the QR codes roommates should use when paying you back.
          </p>
        </header>

        {/* PROFILE */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">
            Payment profile for
          </p>

          <p className="mt-1 text-sm font-semibold">
            {currentMember.display_name}
          </p>
        </section>

        {/* EXISTING METHODS */}

        {paymentMethodsWithUrls.length > 0 && (
          <section className="mt-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                  Saved payment methods
                </h2>

                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  You can keep a separate QR for each provider.
                </p>
              </div>

              <span className="text-xs text-[var(--text-muted)]">
                {paymentMethodsWithUrls.length}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {paymentMethodsWithUrls.map(
                (method) => (
                  <div
                    key={method.id}
                    className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold capitalize">
                          {method.provider === "tng"
                            ? "Touch 'n Go"
                            : method.provider}
                        </p>

                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Saved QR
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
  <span className="rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-1 text-[10px] font-medium text-[var(--accent)]">
    Active
  </span>

  <form
  action={deletePaymentMethod.bind(
    null,
    id,
    currentMember.id,
    method.id
  )}
>
  <DeletePaymentMethodButton
    provider={method.provider}
  />
</form>
</div>
                    </div>

                    {method.qrSignedUrl && (
                      <div className="mt-4 overflow-hidden rounded-[16px] border border-[var(--border)] bg-white p-3">
                        <img
                          src={method.qrSignedUrl}
                          alt={`${method.provider} payment QR`}
                          className="mx-auto h-auto w-full max-w-[260px] object-contain"
                        />
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </section>
        )}

        {/* FORM */}

        <PaymentMethodForm
          houseId={id}
          memberId={currentMember.id}
          existingMethods={
            paymentMethodsWithUrls
          }
        />

        <BottomNav houseId={id} />
      </div>
    </main>
  );
}