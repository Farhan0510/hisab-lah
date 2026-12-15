import Link from "next/link";
import { formatMoney } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../../bottom-nav";
import {
  createExpenseFromRecurringBill,
} from "./edit/actions";


function frequencyLabel(value: string) {
  if (value === "weekly") return "Every week";
  if (value === "monthly") return "Every month";
  if (value === "yearly") return "Every year";

  return value;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

export default async function RecurringBillDetailPage({
  params,
}: {
  params: Promise<{
    id: string;
    billId: string;
  }>;
}) {
  const { id, billId } = await params;

  const supabase = await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user. Splits are embedded.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { data: billRow },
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
        user_id,
        role,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("recurring_bills")
      .select(
        `
        id,
        house_id,
        title,
        category,
        amount,
        currency,
        paid_by,
        frequency,
        next_due_date,
        notes,
        is_active,
        split_method,
        created_by,
        created_at,
        recurring_bill_splits (
          id,
          member_id,
          split_value
        )
        `
      )
      .eq("id", billId)
      .eq("house_id", id)
      .single(),
  ]);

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
    formatMoney(amount, house.base_currency);

  // =========================================
  // MEMBERS
  // =========================================

  const members = membersData ?? [];

  const currentMember = members.find(
    (member) => member.user_id === user.id
  );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // BILL
  // =========================================

  if (!billRow) {
    return (
      <main className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]">
        <div className="mx-auto max-w-md">
          <p className="text-lg font-semibold">
            Recurring bill not found.
          </p>

          <Link
            href={`/house/${id}/recurring`}
            className="mt-6 inline-flex text-sm font-medium text-[var(--accent)]"
          >
            ← Back to recurring bills
          </Link>
        </div>
      </main>
    );
  }

  const {
    recurring_bill_splits: splitRowsData,
    ...bill
  } = billRow;

  // =========================================
  // SPLITS
  // =========================================

  const splitRows: {
    id: string;
    member_id: string;
    split_value: number | string | null;
  }[] = splitRowsData ?? [];

  // =========================================
  // LOOKUPS + PERMISSIONS
  // =========================================

  const memberMap = new Map(
    members.map((member) => [
      member.id,
      member.display_name,
    ])
  );

  const payerName =
    memberMap.get(bill.paid_by) || "Unknown";

  // =========================================
  // CATEGORY DISPLAY
  // =========================================

  const builtInCategoryLabels: Record<
    string,
    string
  > = {
    rent: "🏠 Rent",
    electricity: "⚡ Electricity",
    water: "💧 Water",
    wifi: "📶 Wi-Fi",
    food: "🍔 Food",
    groceries: "🛒 Groceries",
    transport: "🚗 Transport",
    household: "🧹 Household",
    other: "📦 Other",
  };

  let categoryDisplay: string =
  builtInCategoryLabels[
    bill.category
  ] || "";
  
  if (!categoryDisplay) {
    const {
      data: customCategory,
    } = await supabase
      .from("house_categories")
      .select("name, emoji")
      .eq("house_id", id)
      .ilike(
        "name",
        bill.category
      )
      .maybeSingle();

    if (customCategory) {
      categoryDisplay =
        `${customCategory.emoji} ${customCategory.name}`;
    }
  }

  if (!categoryDisplay) {
    categoryDisplay =
      bill.category
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map(
          (word: string) =>
            word
              .charAt(0)
              .toUpperCase() +
            word.slice(1)
        )
        .join(" ");
  }

  const isCreator =
    bill.created_by === user.id;

  const isOwner =
    house.created_by === user.id;

  const canManage =
    isCreator || isOwner;

  // =========================================
  // DUE DATE
  // =========================================

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dueDate = new Date(
    `${bill.next_due_date}T00:00:00`
  );

  const daysUntilDue = Math.ceil(
    (dueDate.getTime() - today.getTime()) /
    (1000 * 60 * 60 * 24)
  );

  const overdue =
    bill.is_active &&
    daysUntilDue < 0;

  const dueSoon =
    bill.is_active &&
    daysUntilDue >= 0 &&
    daysUntilDue <= 7;

  let dueLabel = formatDate(
    bill.next_due_date
  );

  if (overdue) {
    const overdueDays = Math.abs(
      daysUntilDue
    );

    dueLabel = `${overdueDays} day${overdueDays === 1 ? "" : "s"
      } overdue`;
  } else if (
    bill.is_active &&
    daysUntilDue === 0
  ) {
    dueLabel = "Due today";
  } else if (
    bill.is_active &&
    daysUntilDue === 1
  ) {
    dueLabel = "Due tomorrow";
  } else if (dueSoon) {
    dueLabel = `Due in ${daysUntilDue} days`;
  }

  // =========================================
  // PAGE
  // =========================================

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-28">

        {/* BACK */}

        <Link
          href={`/house/${id}/recurring`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Recurring bills
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <div className="mt-1 flex items-start justify-between gap-4">
            <h1 className="min-w-0 flex-1 truncate text-[28px] font-semibold tracking-[-0.035em]">
              {bill.title}
            </h1>

            {!bill.is_active && (
              <span className="mt-1 shrink-0 rounded-full bg-[var(--surface-raised)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-muted)]">
                Paused
              </span>
            )}

            {overdue && (
              <span className="mt-1 shrink-0 rounded-full bg-[var(--danger-soft)] px-2.5 py-1 text-[10px] font-medium text-[var(--danger)]">
                Overdue
              </span>
            )}

            {!overdue &&
              dueSoon &&
              bill.is_active && (
                <span className="mt-1 shrink-0 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[10px] font-medium text-[var(--warning)]">
                  Due soon
                </span>
              )}
          </div>
        </header>

        {/* AMOUNT */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Usual amount
          </p>

          <p
            className="mt-1 text-[32px] font-semibold tracking-[-0.04em]"
            style={{
              fontVariantNumeric:
                "tabular-nums",
            }}
          >
            {formatMoney(
              Number(bill.amount),
              bill.currency || house.base_currency
            )}
          </p>

          <div className="mt-5 border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-[var(--text-muted)]">
                Next due
              </span>

              <span
                className={`text-right text-sm font-medium ${overdue
                    ? "text-[var(--danger)]"
                    : dueSoon
                      ? "text-[var(--warning)]"
                      : "text-[var(--text-primary)]"
                  }`}
              >
                {bill.is_active
                  ? dueLabel
                  : formatDate(
                    bill.next_due_date
                  )}
              </span>
            </div>
          </div>
        </section>

        {/* DETAILS */}

        <section className="mt-6 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
          <DetailRow
            label="Frequency"
            value={frequencyLabel(
              bill.frequency
            )}
          />

          <DetailRow
            label="Usually paid by"
            value={payerName}
          />

          <DetailRow
            label="Category"
            value={categoryDisplay}
          />

          <DetailRow
            label="Split method"
            value={bill.split_method}
          />

          <DetailRow
            label="Status"
            value={
              bill.is_active
                ? "Active"
                : "Paused"
            }
            valueClassName={
              bill.is_active
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)]"
            }
            last={!bill.notes}
          />

          {bill.notes && (
            <div className="px-4 py-4">
              <p className="text-xs text-[var(--text-muted)]">
                Notes
              </p>

              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
                {bill.notes}
              </p>
            </div>
          )}
        </section>

        {/* SPLIT */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Split
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {splitRows.length}{" "}
              {splitRows.length === 1
                ? "person"
                : "people"}
            </span>
          </div>

          <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            {splitRows.map(
              (row, index) => {
                let valueLabel = "Equal";

                if (
                  bill.split_method ===
                  "exact"
                ) {
                  valueLabel = formatMoney(
                    Number(
                      row.split_value
                    ),
                    bill.currency ||
                      house.base_currency
                  );
                }

                if (
                  bill.split_method ===
                  "percentage"
                ) {
                  valueLabel = `${Number(
                    row.split_value
                  ).toFixed(2)}%`;
                }

                if (
                  bill.split_method ===
                  "shares"
                ) {
                  valueLabel = `${Number(
                    row.split_value
                  )} share${Number(
                    row.split_value
                  ) === 1
                      ? ""
                      : "s"
                    }`;
                }

                const memberName =
                  memberMap.get(
                    row.member_id
                  ) || "Unknown";

                const initials =
                  String(memberName)
                    .split(/\s+/)
                    .filter(Boolean)
                    .map(
                      (part: string) =>
                        part[0]
                    )
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                return (
                  <div
                    key={row.id}
                    className={`flex items-center gap-3 px-4 py-4 ${index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                      }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
                      {initials}
                    </div>

                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {memberName}
                    </span>

                    <span className="shrink-0 text-sm text-[var(--text-secondary)]">
                      {valueLabel}
                    </span>
                  </div>
                );
              }
            )}
          </div>
        </section>

        {/* ACTIONS */}

        <section className="mt-7 space-y-2.5">
          <form
  action={async () => {
    "use server";

    await createExpenseFromRecurringBill(
      id,
      bill.id,
      bill.next_due_date
    );
  }}
>
  <button
    type="submit"
    className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
  >
    {(bill.currency || house.base_currency) !==
    house.base_currency
      ? "Review rate & create expense"
      : "Create expense now"}
  </button>
</form>

<p className="px-2 text-center text-[11px] leading-5 text-[var(--text-muted)]">
  {(bill.currency || house.base_currency) !==
  house.base_currency
    ? `This bill is in ${bill.currency}. You'll confirm today's exchange rate before the expense is created. `
    : ""}
  Creates the expense for{" "}
  {formatDate(
    bill.next_due_date
  )}{" "}
  and moves this bill to its next due date.
</p>

          {canManage && (
            <Link
              href={`/house/${id}/recurring/${bill.id}/edit`}
              className="block rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
            >
              Manage recurring bill
            </Link>
          )}
        </section>

        <BottomNav houseId={id} />
      </div>
    </main>
  );
}

function DetailRow({
  label,
  value,
  last = false,
  valueClassName = "",
}: {
  label: string;
  value: string;
  last?: boolean;
  valueClassName?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 px-4 py-4 ${last
          ? ""
          : "border-b border-[var(--border)]"
        }`}
    >
      <span className="text-sm text-[var(--text-muted)]">
        {label}
      </span>

      <span
        className={`text-right text-sm font-medium capitalize ${valueClassName}`}
      >
        {value}
      </span>
    </div>
  );
}