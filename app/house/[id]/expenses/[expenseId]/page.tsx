import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DeleteExpenseButton from "../delete-expense-button";
import BottomNav from "../../bottom-nav";

import CommentForm from "./comment-form";
import {
  deleteExpenseComment,
} from "./comment-actions";


function money(value: number) {
  return `RM ${value.toFixed(2)}`;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(
    new Date(
      `${date}T00:00:00`
    )
  );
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

function formatSplitMethod(
  method: string
) {
  if (method === "equal") {
    return "Equal";
  }

  if (method === "exact") {
    return "Exact amount";
  }

  if (method === "percentage") {
    return "Percentage";
  }

  if (method === "shares") {
    return "Shares";
  }

  return method;
}

function categoryLabel(
  category: string
) {
  const labels: Record<
    string,
    string
  > = {
    rent: "🏠 Rent",
    electricity:
      "⚡ Electricity",
    water: "💧 Water",
    wifi: "📶 Wi-Fi",
    food: "🍔 Food",
    groceries:
      "🛒 Groceries",
    transport:
      "🚗 Transport",
    household:
      "🧹 Household",
    other: "📦 Other",
  };

  return (
    labels[category] ||
    "📦 Other"
  );
}

function initials(name: string) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (part: string) =>
        part[0]
    )
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default async function ExpenseDetailPage({
  params,
}: {
  params: Promise<{
    id: string;
    expenseId: string;
  }>;
}) {
  const {
    id,
    expenseId,
  } = await params;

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
      .select(
        "id, name, created_by"
      )
      .eq("id", id)
      .single();

  if (!house) {
    redirect("/dashboard");
  }

  // =========================================
  // EXPENSE
  // =========================================

  const { data: expense } =
    await supabase
      .from("expenses")
      .select(
        `
        id,
        house_id,
        title,
        category,
        amount,
        paid_by,
        split_method,
        expense_date,
        notes,
        receipt_url,
        created_by,
        created_at,
        recurring_bill_id,
recurring_due_date
        `
      )
      .eq("id", expenseId)
      .eq("house_id", id)
      .single();

  if (!expense) {
    redirect(
      `/house/${id}/expenses`
    );
  }

  // =========================================
  // PERMISSION
  // =========================================

  const canManageExpense =
    house.created_by === user.id ||
    expense.created_by ===
      user.id;

  // =========================================
  // MEMBERS
  // =========================================

  const { data: membersData } =
    await supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id
        `
      )
      .eq("house_id", id)
      .order("created_at");

  const members =
    membersData ?? [];

  const memberMap =
    new Map(
      members.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );


    const userNameMap =
  new Map<string, string>();

for (const member of members) {
  if (member.user_id) {
    userNameMap.set(
      member.user_id,
      member.display_name
    );
  }
}

  const payerName =
    memberMap.get(
      expense.paid_by
    ) || "Unknown";

      // =========================================
  // RECURRING SOURCE
  // =========================================

  let recurringSource: {
    id: string;
    title: string;
    next_due_date: string;
    frequency: string;
    is_active: boolean;
  } | null = null;

  if (
    expense.recurring_bill_id
  ) {
    const {
      data: recurringBill,
    } = await supabase
      .from("recurring_bills")
      .select(
        `
        id,
        title,
        next_due_date,
        frequency,
        is_active
        `
      )
      .eq(
        "id",
        expense.recurring_bill_id
      )
      .eq(
        "house_id",
        id
      )
      .maybeSingle();

    recurringSource =
      recurringBill ?? null;
  }

  // =========================================
  // SPLITS
  // =========================================

  const { data: splitsData } =
    await supabase
      .from("expense_splits")
      .select(
        `
        member_id,
        amount_owed
        `
      )
      .eq(
        "expense_id",
        expenseId
      );

  const splits =
    splitsData ?? [];


  // =========================================
  // COMMENTS
  // =========================================

  const {
    data: commentsData,
  } = await supabase
    .from("expense_comments")
    .select(
      `
      id,
      user_id,
      comment,
      created_at
      `
    )
    .eq(
      "expense_id",
      expenseId
    )
    .eq("house_id", id)
    .order("created_at", {
      ascending: true,
    });

  const comments =
    commentsData ?? [];

  // =========================================
  // PRIVATE RECEIPT
  // =========================================

  let receiptSignedUrl:
    | string
    | null = null;

  if (expense.receipt_url) {
    const { data } =
      await supabase.storage
        .from("receipts")
        .createSignedUrl(
          expense.receipt_url,
          60 * 10
        );

    if (data?.signedUrl) {
      receiptSignedUrl =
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
          href={`/house/${id}/expenses`}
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
            {expense.title}
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {categoryLabel(
              expense.category
            )}
          </p>
        </header>

        {/* TOTAL */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Total
          </p>

          <p
            className="mt-1 text-[32px] font-semibold tracking-[-0.04em]"
            style={{
              fontVariantNumeric:
                "tabular-nums",
            }}
          >
            {money(
              Number(
                expense.amount
              )
            )}
          </p>

          <div className="mt-5 flex items-center gap-3 border-t border-[var(--border)] pt-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
              {initials(
                payerName
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs text-[var(--text-muted)]">
                Paid by
              </p>

              <p className="mt-0.5 truncate text-sm font-medium">
                {payerName}
              </p>
            </div>

            <p className="text-xs text-[var(--text-muted)]">
              {formatDate(
                expense.expense_date
              )}
            </p>
          </div>
        </section>

                {/* RECURRING SOURCE */}

        {expense.recurring_bill_id && (
          <section className="mt-5 rounded-[18px] border border-[var(--accent)]/20 bg-[var(--accent-soft)] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--surface-raised)] text-lg">
                🔁
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent)]">
                  Recurring expense
                </p>

                <p className="mt-1 text-sm font-semibold">
                  {recurringSource?.title ||
                    expense.title}
                </p>

                {expense.recurring_due_date && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    This occurrence:{" "}
                    {formatDate(
                      expense.recurring_due_date
                    )}
                  </p>
                )}

                {recurringSource && (
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Next recurring bill:{" "}
                    {formatDate(
                      recurringSource.next_due_date
                    )}
                  </p>
                )}

                <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
                  Editing this expense only changes this occurrence. The recurring bill continues separately.
                </p>
              </div>
            </div>

            {recurringSource && (
              <Link
                href={`/house/${id}/recurring/${recurringSource.id}`}
                className="mt-4 flex items-center justify-between rounded-[13px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-medium transition hover:bg-[var(--surface-hover)]"
              >
                <span>
                  View recurring bill
                </span>

                <span className="text-[var(--accent)]">
                  →
                </span>
              </Link>
            )}
          </section>
        )}

        {/* DETAILS */}

        <section className="mt-5 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
          <DetailRow
            label="Date"
            value={formatDate(
              expense.expense_date
            )}
          />

          <DetailRow
            label="Category"
            value={categoryLabel(
              expense.category
            )}
          />

          <DetailRow
            label="Split method"
            value={formatSplitMethod(
              expense.split_method
            )}
            last
          />
        </section>

        {/* SPLIT BREAKDOWN */}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Split breakdown
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              {splits.length}{" "}
              {splits.length === 1
                ? "person"
                : "people"}
            </span>
          </div>

          {splits.length === 0 ? (
            <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-sm text-[var(--text-muted)]">
                No split information found.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {splits.map(
                (
                  split,
                  index
                ) => {
                  const name =
                    memberMap.get(
                      split.member_id
                    ) ||
                    "Unknown";

                  return (
                    <div
                      key={
                        split.member_id
                      }
                      className={`flex items-center gap-3 px-4 py-4 ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold text-[var(--text-secondary)]">
                        {initials(
                          name
                        )}
                      </div>

                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {name}
                      </span>

                      <span
                        className="shrink-0 text-sm font-semibold"
                        style={{
                          fontVariantNumeric:
                            "tabular-nums",
                        }}
                      >
                        {money(
                          Number(
                            split.amount_owed
                          )
                        )}
                      </span>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>

        {/* NOTES */}

        {expense.notes && (
          <section className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Notes
            </p>

            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
              {expense.notes}
            </p>
          </section>
        )}

        {/* RECEIPT */}

        {receiptSignedUrl && (
          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Receipt
              </h2>

              <a
                href={
                  receiptSignedUrl
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-[var(--accent)]"
              >
                Open full size
              </a>
            </div>

            <a
              href={
                receiptSignedUrl
              }
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-3"
            >
              <div className="overflow-hidden rounded-[14px] bg-white">
                <img
                  src={
                    receiptSignedUrl
                  }
                  alt="Expense receipt"
                  className="max-h-80 w-full object-contain"
                />
              </div>
            </a>
          </section>
        )}


        {/* COMMENTS */}

<section className="mt-7">
  <div className="mb-3 flex items-center justify-between">
    <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
      Comments
    </h2>

    <span className="text-xs text-[var(--text-muted)]">
      {comments.length}
    </span>
  </div>

  <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
    <CommentForm
      houseId={id}
      expenseId={
        expenseId
      }
    />
  </div>

  {comments.length > 0 && (
    <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
      {comments.map(
        (
          comment,
          index
        ) => {
          const authorName =
            userNameMap.get(
              comment.user_id
            ) ||
            "Former member";

          const canDeleteComment =
            comment.user_id ===
              user.id ||
            house.created_by ===
              user.id;

          return (
            <div
              key={
                comment.id
              }
              className={`px-4 py-4 ${
                index > 0
                  ? "border-t border-[var(--border)]"
                  : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">
                    {authorName}
                  </p>

                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {formatCreatedAt(
                      comment.created_at
                    )}
                  </p>
                </div>

                {canDeleteComment && (
                  <form
                    action={async () => {
                      "use server";

                      await deleteExpenseComment(
                        id,
                        expenseId,
                        comment.id
                      );
                    }}
                  >
                    <button
                      type="submit"
                      className="text-xs font-medium text-[var(--danger)]"
                    >
                      Delete
                    </button>
                  </form>
                )}
              </div>

              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-secondary)]">
                {comment.comment}
              </p>
            </div>
          );
        }
      )}
    </div>
  )}
</section>

        {/* CREATED */}

        <p className="mt-6 text-center text-[11px] text-[var(--text-muted)]">
          Created{" "}
          {formatCreatedAt(
            expense.created_at
          )}
        </p>

                {/* DUPLICATE */}

        <Link
          href={`/house/${id}/expenses/new?duplicate=${expense.id}`}
          className="mt-7 flex items-center justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-sm font-semibold transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
        >
          <div>
            <p>
              Duplicate expense
            </p>

            <p className="mt-0.5 text-[11px] font-normal text-[var(--text-muted)]">
              Copy details and split
            </p>
          </div>

          <span className="text-lg text-[var(--accent)]">
            ⧉
          </span>
        </Link>

        {/* ACTIONS */}

        {canManageExpense && (
          <section className="mt-7 grid grid-cols-2 gap-2">
            <Link
              href={`/house/${id}/expenses/${expense.id}/edit`}
              className="rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
            >
              Edit this expense
            </Link>

            <div className="flex items-center justify-center rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)]">
              <DeleteExpenseButton
                houseId={id}
                expenseId={
                  expense.id
                }
                expenseTitle={
                  expense.title
                }
              />
            </div>
          </section>
        )}

        <BottomNav
          houseId={id}
        />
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