import Link from "next/link";
import { CURRENCIES } from "@/lib/currency";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import {
  createGroceryRun,
} from "./actions";

import GroceryMemberSelector from "../grocery-member-selector";

import ReceiptImportPrefill from "./receipt-import-prefill";
import SubmitButton from "@/components/submit-button";

function malaysiaDateInputValue() {
  const parts =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "Asia/Kuala_Lumpur",
        year:
          "numeric",
        month:
          "2-digit",
        day:
          "2-digit",
      }
    ).formatToParts(
      new Date()
    );

  const year =
    parts.find(
      (part) =>
        part.type ===
        "year"
    )?.value;

  const month =
    parts.find(
      (part) =>
        part.type ===
        "month"
    )?.value;

  const day =
    parts.find(
      (part) =>
        part.type ===
        "day"
    )?.value;

  return `${year}-${month}-${day}`;
}

export default async function NewGroceryRunPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
  }>;

  searchParams: Promise<{
    error?: string;
    fromReceipt?: string;
  }>;
}) {
  const { id } =
    await params;

  const query =
    await searchParams;

  const fromReceipt =
    query.fromReceipt ===
    "1";

  const supabase =
    await createClient();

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
    {
      data: house,
    },
    {
      data:
        membersData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from(
        "houses"
      )
      .select(
        "id, name, base_currency"
      )
      .eq(
        "id",
        id
      )
      .single(),

    supabase
      .from(
        "house_members"
      )
      .select(
        `
        id,
        display_name,
        user_id,
        created_at
        `
      )
      .eq(
        "house_id",
        id
      )
      .order(
        "created_at"
      ),
  ]);

  // =========================================
  // USER
  // =========================================

  if (!user) {
    redirect(
      "/login"
    );
  }

  // =========================================
  // HOUSE
  // =========================================

  if (!house) {
    redirect(
      "/dashboard"
    );
  }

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
    redirect(
      "/dashboard"
    );
  }

  const today =
    malaysiaDateInputValue();

  const action =
    createGroceryRun.bind(
      null,
      id
    );

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-12">

        {/* BACK */}

        <Link
          href={`/house/${id}/groceries`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Groceries
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {
              house.name
            }
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            New grocery run
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Pick the roommates involved first.
            You&apos;ll assign individual items on
            the next screen.
          </p>
        </header>

        {/* ERROR */}

        {query.error && (
          <div className="mt-5 rounded-[16px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3.5">
            <p className="text-sm text-[var(--danger)]">
              {
                query.error
              }
            </p>
          </div>
        )}

        {/* FORM */}

        <form
          action={
            action
          }
          className="mt-6 space-y-6"
        >
          <ReceiptImportPrefill
            defaultTitle=""
            defaultDate={
              today
            }
            enabled={
              fromReceipt
            }
          />

          <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <label
              htmlFor="currency"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              Currency
            </label>

            <select
              id="currency"
              name="currency"
              defaultValue={house.base_currency}
              className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
            >
              {CURRENCIES.map((item) => (
                <option
                  key={item.code}
                  value={item.code}
                >
                  {item.symbol} {item.code}
                  {item.code === house.base_currency
                    ? " (house currency)"
                    : ""}
                </option>
              ))}
            </select>

            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Item prices are entered in this currency. If it differs from the house currency you&apos;ll confirm the exchange rate when you finish the run.
            </p>
          </div>

          {/* PARTICIPANTS */}

          <section>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                  Who&apos;s included?
                </h2>

                <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                  Everyone is selected by default. You
                  can still choose different people for
                  each grocery item later.
                </p>
              </div>

              <span className="shrink-0 text-xs text-[var(--text-muted)]">
                {
                  members.length
                }{" "}
                {
                  members.length ===
                  1
                    ? "roommate"
                    : "roommates"
                }
              </span>
            </div>

            <div className="mt-3">
              <GroceryMemberSelector
                members={
                  members
                }
                currentMemberId={
                  currentMember.id
                }
              />
            </div>
          </section>

          {/* EXPLANATION */}

          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
            <p className="text-xs leading-5 text-[var(--text-muted)]">
              This only creates a draft grocery run.
              No balances change until you finish the
              run and convert it into an itemized
              expense.
            </p>
          </div>

          {/* ACTIONS */}

          <div className="space-y-2.5">
            <SubmitButton
              className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
              pendingText="Creating..."
            >
              Create grocery run
            </SubmitButton>

            <Link
              href={`/house/${id}/groceries`}
              className="block rounded-[14px] border border-[var(--border)] bg-[var(--surface)] py-3.5 text-center text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}