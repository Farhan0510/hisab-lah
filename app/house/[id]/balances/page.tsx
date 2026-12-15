import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { signAvatarUrls } from "@/lib/signed-urls";
import { separateEmbeddedSplits } from "@/lib/expense-splits";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";

import {
  calculateGroupBalances,
  calculateGroupDirectDebts,
  computeDebts,
} from "@/lib/balances";


function initials(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  if (parts.length === 1) {
    return parts[0]
      .slice(0, 1)
      .toUpperCase();
  }

  return `${parts[0][0]}${
    parts[parts.length - 1][0]
  }`.toUpperCase();
}

function QrIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="6" height="6" />
      <rect x="15" y="3" width="6" height="6" />
      <rect x="3" y="15" width="6" height="6" />
      <path d="M15 15h3v3h-3z" />
      <path d="M18 18h3v3" />
      <path d="M15 21h3" />
      <path d="M21 15v3" />
    </svg>
  );
}

function PayIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

export default async function BalancesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase =
    await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // Everything here needs only the house id, so it
  // runs alongside the auth check; RLS scopes each
  // query to the signed-in user. Splits are embedded.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { data: expensesData },
    {
      data: settlementsData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, base_currency, simplify_debts")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id,
        role,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("expenses")
      .select(
        `
        id,
        title,
        category,
        amount,
        paid_by,
        expense_date,
        notes,
        balance_group,
        expense_splits (
          expense_id,
          member_id,
          amount_owed
        )
        `
      )
      .eq("house_id", id),

    supabase
      .from("settlements")
      .select(
        `
        id,
        from_member,
        to_member,
        amount,
        settlement_date,
        status,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at", {
        ascending: false,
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

  const currency = house.base_currency;

  const money = (amount: number) =>
    formatMoney(amount, currency);

  // =========================================
  // MEMBERS
  // =========================================

  const members =
    membersData ?? [];

  const currentMember =
    members.find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  // =========================================
  // MEMBER AVATARS + PAYMENT METHODS (parallel)
  // =========================================

  const linkedUserIds =
    members
      .map(
        (member) =>
          member.user_id
      )
      .filter(
        (
          userId
        ): userId is string =>
          Boolean(userId)
      );

  const memberIds =
    members.map(
      (member) =>
        member.id
    );

  const [
    profileAvatars,
    paymentMethods,
  ] = await Promise.all([
    linkedUserIds.length > 0
      ? supabase
          .from("profiles")
          .select(
            `
            id,
            avatar_url
            `
          )
          .in(
            "id",
            linkedUserIds
          )
          .then(
            ({ data }) =>
              (data ?? []) as {
                id: string;
                avatar_url: string | null;
              }[]
          )
      : Promise.resolve([]),

    memberIds.length > 0
      ? supabase
          .from(
            "member_payment_methods"
          )
          .select(
            `
            house_member_id,
            provider,
            qr_path
            `
          )
          .in(
            "house_member_id",
            memberIds
          )
          .then(
            ({ data }) =>
              (data ?? []) as {
                house_member_id: string;
                provider: string;
                qr_path: string;
              }[]
          )
      : Promise.resolve([]),
  ]);

  const avatarPathByUserId =
    new Map(
      profileAvatars.map(
        (profile) => [
          profile.id,
          profile.avatar_url,
        ]
      )
    );

  const avatarUrlByMemberId =
    new Map<
      string,
      string
    >();

  // One request for all avatars; URLs are reused per
  // viewer so the browser can cache the images.
  const signedAvatarUrls =
    await signAvatarUrls(
      supabase,
      user.id,
      [...avatarPathByUserId.values()]
    );

  for (const member of members) {
    if (!member.user_id) {
      continue;
    }

    const avatarPath =
      avatarPathByUserId.get(
        member.user_id
      );

    if (!avatarPath) {
      continue;
    }

    const signedUrl =
      signedAvatarUrls.get(
        avatarPath
      );

    if (signedUrl) {
      avatarUrlByMemberId.set(
        member.id,
        signedUrl
      );
    }
  }

  // =========================================
  // EXPENSES + SPLITS
  // =========================================

  const {
    expenses,
    splits,
  } =
    separateEmbeddedSplits(
      expensesData
    );

   // =========================================
  // SETTLEMENTS
  // =========================================

  const settlements =
    settlementsData ?? [];

  const confirmedSettlements =
    settlements.filter(
      (settlement) =>
        settlement.status ===
        "confirmed"
    );

  const pendingSettlements =
    settlements.filter(
      (settlement) =>
        settlement.status ===
        "pending"
    );

  const pendingYouSent =
    pendingSettlements.filter(
      (settlement) =>
        settlement.from_member ===
        currentMember.id
    );

  const pendingForYou =
    pendingSettlements.filter(
      (settlement) =>
        settlement.to_member ===
        currentMember.id
    );

  // =========================================
  // CALCULATE BALANCES
  // =========================================

  const simplify =
    Boolean(house.simplify_debts);

  const { balances, debts } =
    computeDebts(
      members,
      expenses,
      splits,
      confirmedSettlements,
      simplify
    );

const bigBillBalances =
  calculateGroupBalances(
    members,
    expenses,
    splits,
    "big_bill"
  );

const dailyBalances =
  calculateGroupBalances(
    members,
    expenses,
    splits,
    "daily"
  );

  const currentBalance =
    balances[
      currentMember.id
    ] || 0;

    const currentBigBillBalance =
  bigBillBalances[
    currentMember.id
  ] || 0;

const currentDailyBalance =
  dailyBalances[
    currentMember.id
  ] || 0;

  // Direct mode only: who you owe / who owes you
  // within each expense group (settlements are not
  // tagged by group, so they are not applied).
  function groupPairs(
    group: "big_bill" | "daily"
  ) {
    if (simplify) {
      return undefined;
    }

    return calculateGroupDirectDebts(
      expenses,
      splits,
      group
    )
      .filter(
        (debt) =>
          debt.fromMemberId ===
            currentMember!.id ||
          debt.toMemberId ===
            currentMember!.id
      )
      .map((debt) => {
        const youOwe =
          debt.fromMemberId ===
          currentMember!.id;

        const other =
          memberMap.get(
            youOwe
              ? debt.toMemberId
              : debt.fromMemberId
          ) || "Unknown";

        return {
          text: youOwe
            ? `You owe ${other}`
            : `${other} owes you`,
          amount: debt.amount,
          youOwe,
        };
      });
  }

  const bigBillPairs =
    groupPairs("big_bill");

  const dailyPairs =
    groupPairs("daily");

  const debtsYouOwe =
    debts.filter(
      (debt) =>
        debt.fromMemberId ===
        currentMember.id
    );

  const debtsOwedToYou =
    debts.filter(
      (debt) =>
        debt.toMemberId ===
        currentMember.id
    );


  const paymentMethodMap =
    new Map(
      paymentMethods.map(
        (method) => [
          method.house_member_id,
          method,
        ]
      )
    );

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* HEADER */}

        <header>
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Balances
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            See what you owe and what others owe you.
          </p>
        </header>

        {/* BALANCE HERO */}

        <section className="relative mt-6 overflow-hidden rounded-[22px] border border-[var(--border)] bg-gradient-to-br from-[var(--surface-raised)] to-[var(--surface)] p-5">
          <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[var(--accent)] opacity-[0.08] blur-3xl" />

          <div className="relative">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              {currentBalance > 0
                ? "You are owed"
                : currentBalance < 0
                ? "You owe"
                : "Your balance"}
            </p>

            <p
              className={`mt-3 text-[36px] font-semibold leading-none tracking-[-0.045em] ${
                currentBalance > 0
                  ? "text-[var(--accent)]"
                  : currentBalance < 0
                  ? "text-[var(--danger)]"
                  : "text-[var(--text-primary)]"
              }`}
              style={{
                fontVariantNumeric:
                  "tabular-nums",
              }}
            >
              {money(
                currentBalance
              )}
            </p>

            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              {currentBalance > 0
                ? "Roommates should pay you back."
                : currentBalance < 0
                ? "You have outstanding repayments."
                : "You are fully settled."}
            </p>

            <Link
              href={`/house/${id}/payment-method`}
              className="mt-5 inline-flex items-center gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] active:scale-[0.98]"
            >
              <QrIcon />
              Manage payment QR
            </Link>
          </div>
        </section>

                {/* BALANCE BREAKDOWN */}

        <section className="mt-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Expense breakdown
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Big bills and everyday spending are tracked separately.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <BalanceGroupCard
              currency={currency}
              icon="🏠"
              title="Big bills"
              balance={
                currentBigBillBalance
              }
              description="Rent, utilities & major costs"
              pairs={bigBillPairs}
            />

            <BalanceGroupCard
              currency={currency}
              icon="🛒"
              title="Daily spend"
              balance={
                currentDailyBalance
              }
              description="Groceries, food & outings"
              pairs={dailyPairs}
            />
          </div>

          {confirmedSettlements.length >
            0 && (
            <p className="mt-2 px-1 text-[10px] leading-4 text-[var(--text-muted)]">
              These two cards show expense balances before general payments. Confirmed payments are reflected in your Overall balance above.
            </p>
          )}
        </section>

                {/* PAYMENTS NEEDING CONFIRMATION */}

        {pendingForYou.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Needs your confirmation
              </h2>

              <span className="rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--warning)]">
                {pendingForYou.length}
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {pendingForYou.map(
                (settlement) => {
                  const senderName =
                    memberMap.get(
                      settlement.from_member
                    ) || "Roommate";

                  return (
                    <Link
                      key={
                        settlement.id
                      }
                      href={`/house/${id}/settlements/${settlement.id}`}
                      className="flex items-center gap-3 rounded-[16px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-3.5 transition active:scale-[0.99]"
                    >
                      <Avatar
                        name={
                          senderName
                        }
                        url={
                          avatarUrlByMemberId.get(
                            settlement.from_member
                          ) || null
                        }
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {senderName} says they paid you
                        </p>

                        <p className="mt-1 text-xs text-[var(--warning)]">
                          Tap to confirm or reject
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold">
                          {money(
                            Number(
                              settlement.amount
                            )
                          )}
                        </p>

                        <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.07em] text-[var(--warning)]">
                          Pending
                        </p>
                      </div>

                      <span className="text-[var(--warning)]">
                        ›
                      </span>
                    </Link>
                  );
                }
              )}
            </div>
          </section>
        )}

        {/* YOU OWE */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              You owe
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {debtsYouOwe.length}
            </span>
          </div>

          {debtsYouOwe.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-sm text-[var(--text-muted)]">
                You do not owe anyone right now.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {debtsYouOwe.map(
                (debt) => {
                  const name =
                    memberMap.get(
                      debt.toMemberId
                    ) || "Unknown";

                  const hasQr =
                    paymentMethodMap.has(
                      debt.toMemberId
                    );

                    const pendingPayment =
  pendingYouSent.find(
    (settlement) =>
      settlement.to_member ===
      debt.toMemberId
  );

                  return (
                    <div
                      key={`${debt.fromMemberId}-${debt.toMemberId}`}
                      className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]"
                    >
                      <div className="flex items-center gap-3 px-4 py-4">
                        <Avatar
  name={name}
  url={
    avatarUrlByMemberId.get(
      debt.toMemberId
    ) || null
  }
  size="large"
/>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {name}
                          </p>

                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            You owe
                          </p>
                        </div>

                        <p
                          className="shrink-0 text-base font-semibold text-[var(--danger)]"
                          style={{
                            fontVariantNumeric:
                              "tabular-nums",
                          }}
                        >
                          {money(
                            debt.amount
                          )}
                        </p>
                      </div>

                      {pendingPayment && (
  <Link
    href={`/house/${id}/settlements/${pendingPayment.id}`}
    className="mx-3 mb-3 flex items-center justify-between rounded-[12px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-3 py-2.5"
  >
    <div>
      <p className="text-[11px] font-semibold text-[var(--warning)]">
        Payment awaiting confirmation
      </p>

      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
        {name} has not confirmed it yet.
      </p>
    </div>

    <p className="shrink-0 text-xs font-semibold text-[var(--warning)]">
      {money(
        Number(
          pendingPayment.amount
        )
      )}
      {"  ›"}
    </p>
  </Link>
)}

                      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] p-3">
                        {hasQr ? (
                          <Link
                            href={`/house/${id}/pay/${debt.toMemberId}?amount=${debt.amount}`}
                            className="flex items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] px-3 py-3 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.98]"
                          >
                            <PayIcon />
                            Pay now
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="rounded-[13px] bg-[var(--surface-raised)] px-3 py-3 text-sm font-medium text-[var(--text-muted)]"
                          >
                            No QR available
                          </button>
                        )}

                        <Link
                          href={`/house/${id}/settlements/new?from=${currentMember.id}&to=${debt.toMemberId}&amount=${debt.amount}`}
                          className="rounded-[13px] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-3 text-center text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] active:scale-[0.98]"
                        >
                          Record payment
                        </Link>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>

        {/* OWED TO YOU */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Owed to you
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {
                debtsOwedToYou.length
              }
            </span>
          </div>

          {debtsOwedToYou.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-sm text-[var(--text-muted)]">
                Nobody currently owes you.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {debtsOwedToYou.map(
                (
                  debt,
                  index
                ) => {
                  const name =
                    memberMap.get(
                      debt.fromMemberId
                    ) || "Unknown";

                    const pendingPayment =
  pendingForYou.find(
    (settlement) =>
      settlement.from_member ===
      debt.fromMemberId
  );

                  return (
                    <div
                      key={`${debt.fromMemberId}-${debt.toMemberId}`}
                      className={`flex items-center gap-3 px-4 py-4 ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <Avatar
  name={name}
  url={
    avatarUrlByMemberId.get(
      debt.fromMemberId
    ) || null
  }
  size="large"
/>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {name}
                        </p>

                        <p className="mt-1 text-xs text-[var(--text-muted)]">
  owes you
</p>

{pendingPayment && (
  <Link
    href={`/house/${id}/settlements/${pendingPayment.id}`}
    className="mt-1.5 inline-flex rounded-full bg-[var(--warning-soft)] px-2 py-1 text-[9px] font-semibold text-[var(--warning)]"
  >
    {money(
      Number(
        pendingPayment.amount
      )
    )}
    {" pending confirmation →"}
  </Link>
)}
                      </div>

                      <p
                        className="shrink-0 text-base font-semibold text-[var(--accent)]"
                        style={{
                          fontVariantNumeric:
                            "tabular-nums",
                        }}
                      >
                        {money(
                          debt.amount
                        )}
                      </p>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>

        {/* EVERYONE */}

        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Everyone
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {members.length} members
            </span>
          </div>

          <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            {members.map(
              (
                member,
                index
              ) => {
                const balance =
                  balances[
                    member.id
                  ] || 0;

                return (
                  <div
                    key={
                      member.id
                    }
                    className={`flex items-center gap-3 px-4 py-4 ${
                      index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                    }`}
                  >
                    <Avatar
  name={
    member.display_name
  }
  url={
    avatarUrlByMemberId.get(
      member.id
    ) || null
  }
/>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {
                            member.display_name
                          }
                        </p>

                        {member.id ===
                          currentMember.id && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                            You
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {balance > 0
                          ? "Should receive"
                          : balance < 0
                          ? "Owes"
                          : "Settled"}
                      </p>
                    </div>

                    <p
                      className={`shrink-0 text-sm font-semibold ${
                        balance > 0
                          ? "text-[var(--accent)]"
                          : balance < 0
                          ? "text-[var(--danger)]"
                          : "text-[var(--text-muted)]"
                      }`}
                      style={{
                        fontVariantNumeric:
                          "tabular-nums",
                      }}
                    >
                      {balance > 0 &&
                        "+"}
                      {money(
                        balance
                      )}
                    </p>
                  </div>
                );
              }
            )}
          </div>
        </section>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}


function BalanceGroupCard({
  icon,
  title,
  balance,
  description,
  currency,
  pairs,
}: {
  icon: string;
  title: string;
  balance: number;
  description: string;
  currency: string;
  pairs?: {
    text: string;
    amount: number;
    youOwe: boolean;
  }[];
}) {
  const status =
    balance > 0
      ? "You are owed"
      : balance < 0
      ? "You owe"
      : "Settled";

  return (
    <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center gap-2">
        <span className="text-lg">
          {icon}
        </span>

        <p className="text-sm font-semibold">
          {title}
        </p>
      </div>

      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {status}
      </p>

      <p
        className={`mt-1 text-xl font-semibold tracking-[-0.03em] ${
          balance > 0
            ? "text-[var(--accent)]"
            : balance < 0
            ? "text-[var(--danger)]"
            : "text-[var(--text-primary)]"
        }`}
        style={{
          fontVariantNumeric:
            "tabular-nums",
        }}
      >
        {balance > 0 &&
          "+"}
        {formatMoney(balance, currency)}
      </p>

      <p className="mt-2 text-[10px] leading-4 text-[var(--text-muted)]">
        {description}
      </p>

      {pairs && pairs.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-[var(--border)] pt-3">
          {pairs.map((pair) => (
            <li
              key={pair.text}
              className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]"
            >
              <span className="truncate">
                {pair.text}
              </span>

              <span
                className={
                  pair.youOwe
                    ? "text-[var(--danger)]"
                    : "text-[var(--accent)]"
                }
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                {formatMoney(
                  pair.amount,
                  currency
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Avatar({
  name,
  url,
  size = "normal",
}: {
  name: string;
  url: string | null;
  size?: "normal" | "large";
}) {
  const sizeClass =
    size === "large"
      ? "h-11 w-11 text-sm"
      : "h-10 w-10 text-xs";

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]`}
    >
      {url ? (
        <img
          src={url}
          alt={name}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-semibold text-[var(--text-secondary)]">
          {initials(name)}
        </div>
      )}
    </div>
  );
}