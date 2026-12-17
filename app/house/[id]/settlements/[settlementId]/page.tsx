import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DeleteSettlementButton from "../delete-settlement-button";
import BottomNav from "../../bottom-nav";
import {
  confirmSettlement,
  rejectSettlement,
} from "./actions";
import SubmitButton from "@/components/submit-button";


function initials(name: string) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

function formatCreatedAt(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

export default async function SettlementDetailsPage({
  params,
}: {
  params: Promise<{
    id: string;
    settlementId: string;
  }>;
}) {
  const { id, settlementId } = await params;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { data: settlement },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, created_by, base_currency")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id
        `
      )
      .eq("house_id", id),

    supabase
      .from("settlements")
      .select(
        "id, from_member, to_member, amount, settlement_date, notes, proof_url, created_at, created_by, status, confirmed_at, rejected_at"
      )
      .eq("id", settlementId)
      .eq("house_id", id)
      .single(),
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

  // =========================================
  // VERIFY CURRENT USER IS A MEMBER
  // =========================================

  const members = membersData ?? [];

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const currentMember = members.find(
    (member) => member.user_id === user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // PAYMENT
  // =========================================

    if (!settlement) {
    redirect(
      `/house/${id}/activity`
    );
  }

  // =========================================
  // DELETE PERMISSION
  // =========================================

  const canDeleteSettlement =
    house.created_by === user.id ||
    settlement.created_by === user.id;

  // =========================================
  // MEMBERS
  // =========================================

  const memberMap = new Map(
    members.map((member) => [
      member.id,
      member.display_name,
    ])
  );

  const fromName =
    memberMap.get(settlement.from_member) || "Unknown";

  const toName =
    memberMap.get(settlement.to_member) || "Unknown";

const isReceiver =
  currentMember.id ===
  settlement.to_member;

const isPending =
  settlement.status ===
  "pending";

const isConfirmed =
  settlement.status ===
  "confirmed";

const isRejected =
  settlement.status ===
  "rejected";

      // =========================================
  // PRIVATE PAYMENT PROOF
  // =========================================

  let proofSignedUrl:
    | string
    | null = null;

  if (settlement.proof_url) {
    const { data } =
      await supabase.storage
        .from("payment-proofs")
        .createSignedUrl(
          settlement.proof_url,
          60 * 10
        );

    if (data?.signedUrl) {
      proofSignedUrl =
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
          href={`/house/${id}/activity`}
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
            Payment
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Recorded repayment between roommates.
          </p>
        </header>

        {/* AMOUNT */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Amount
          </p>

          <p
            className="mt-1 text-[32px] font-semibold tracking-[-0.04em] text-[var(--accent)]"
            style={{
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {money(Number(settlement.amount))}
          </p>

          <div className="mt-5 border-t border-[var(--border)] pt-4">
            <p className="text-xs text-[var(--text-muted)]">
              Payment direction
            </p>

            <div className="mt-3 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
                {initials(fromName)}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {fromName}
                </p>

                <p className="text-[10px] text-[var(--text-muted)]">
                  Paid
                </p>
              </div>

              <span className="text-[var(--text-muted)]">
                →
              </span>

              <div className="min-w-0 flex-1 text-right">
                <p className="truncate text-sm font-medium">
                  {toName}
                </p>

                <p className="text-[10px] text-[var(--text-muted)]">
                  Received
                </p>
              </div>

              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
                {initials(toName)}
              </div>
            </div>
          </div>
        </section>

{/* STATUS */}

<section
  className={`mt-5 rounded-[16px] border p-4 ${
    isPending
      ? "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
      : isConfirmed
      ? "border-[var(--accent)]/25 bg-[var(--accent-soft)]"
      : "border-[var(--danger)]/25 bg-[var(--danger-soft)]"
  }`}
>
  <p
    className={`text-xs font-semibold ${
      isPending
        ? "text-[var(--warning)]"
        : isConfirmed
        ? "text-[var(--accent)]"
        : "text-[var(--danger)]"
    }`}
  >
    {isPending
      ? "Pending confirmation"
      : isConfirmed
      ? "Payment confirmed"
      : "Payment rejected"}
  </p>

  <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
    {isPending
      ? `${toName} needs to confirm that this payment was received.`
      : isConfirmed
      ? "This payment now affects the house balances."
      : "This payment does not affect the house balances."}
  </p>
</section>


        {/* DETAILS */}

        <section className="mt-5 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
          <DetailRow
            label="Paid by"
            value={fromName}
          />

          <DetailRow
            label="Received by"
            value={toName}
          />

          <DetailRow
            label="Date"
            value={formatDate(settlement.settlement_date)}
            last
          />
        </section>

        {/* NOTES */}

        {settlement.notes && (
          <section className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Notes
            </p>

            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
              {settlement.notes}
            </p>
          </section>
        )}


                {/* PAYMENT PROOF */}

        {settlement.proof_url &&
          proofSignedUrl && (
            <section className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Payment proof
              </p>

              <a
                href={proofSignedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 block overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-3 transition hover:border-[var(--border-strong)]"
              >
                <div className="overflow-hidden rounded-[12px] bg-white">
                  <img
                    src={proofSignedUrl}
                    alt="Payment proof"
                    className="max-h-80 w-full object-contain"
                  />
                </div>

                <p className="mt-3 text-center text-xs font-medium text-[var(--accent)]">
                  Open payment proof
                </p>
              </a>

              <p className="mt-2 text-center text-[10px] leading-4 text-[var(--text-muted)]">
                Private proof attached to this payment.
              </p>
            </section>
          )}

        {/* INFO */}

        <div className="mt-5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            {isConfirmed
  ? `This payment reduces the outstanding balance between ${fromName} and ${toName}.`
  : isPending
  ? "This payment is waiting for confirmation and does not affect balances yet."
  : "This rejected payment does not affect balances."}
          </p>
        </div>

        {/* CONFIRM / REJECT */}

{isPending &&
  isReceiver && (
    <section className="mt-7 grid grid-cols-2 gap-2">
      <form
        action={async () => {
          "use server";

          await rejectSettlement(
            id,
            settlement.id
          );
        }}
      >
        <SubmitButton
          className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] py-3.5 text-sm font-semibold text-[var(--danger)]"
          pendingText="Rejecting..."
        >
          Reject
        </SubmitButton>
      </form>

      <form
        action={async () => {
          "use server";

          await confirmSettlement(
            id,
            settlement.id
          );
        }}
      >
        <SubmitButton
          className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10]"
          pendingText="Confirming..."
        >
          Confirm received
        </SubmitButton>
      </form>
    </section>
  )}

        {/* DELETE */}

        {canDeleteSettlement && (
          <section className="mt-7">
            <div className="rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-4">
              <DeleteSettlementButton
                houseId={id}
                settlementId={settlement.id}
                description={`${fromName} → ${toName} ${money(
                  Number(settlement.amount)
                )}`}
              />
            </div>
          </section>
        )}

        {/* CREATED */}

        <p className="mt-6 text-center text-[11px] text-[var(--text-muted)]">
          Recorded {formatCreatedAt(settlement.created_at)}
        </p>

        <BottomNav houseId={id} />
      </div>
    </main>
  );
}

function DetailRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 px-4 py-4 ${
        last
          ? ""
          : "border-b border-[var(--border)]"
      }`}
    >
      <span className="text-sm text-[var(--text-muted)]">
        {label}
      </span>

      <span className="text-right text-sm font-medium">
        {value}
      </span>
    </div>
  );
}