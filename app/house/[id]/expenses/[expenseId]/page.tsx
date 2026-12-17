import Link from "next/link";
import CurrencyBadge, {
  isForeignCurrency,
} from "../../currency-badge";
import { formatMoney } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DeleteExpenseButton from "../delete-expense-button";
import BottomNav from "../../bottom-nav";

import CommentForm from "./comment-form";
import {
  deleteExpenseComment,
} from "./comment-actions";
import SubmitButton from "@/components/submit-button";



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

function builtInCategoryLabel(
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

  return labels[category] || null;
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
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user. Splits are embedded.

  type ExpenseItem = {
    id: string;
    name: string;
    quantity: number | string;
    total_amount: number | string;
    original_total_amount: number | string | null;
    sort_order: number;
  };

  type ExpenseItemSplit = {
    item_id: string;
    member_id: string;
    amount_owed: number | string;
  };

  const [
    {
      data: { user },
    },
    { data: house },
    {
      data: expenseRow,
    },
    { data: membersData },
    {
      data: commentsData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        "id, name, created_by, base_currency"
      )
      .eq("id", id)
      .single(),

    supabase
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
        recurring_due_date,
        is_itemized,
        original_currency,
        original_amount,
        fx_rate,
        expense_splits (
          member_id,
          amount_owed
        )
        `
      )
      .eq("id", expenseId)
      .eq("house_id", id)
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
      .eq("house_id", id)
      .order("created_at"),

    supabase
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
    formatMoney(amount, house.base_currency);

  // =========================================
  // EXPENSE + SPLITS
  // =========================================

  if (!expenseRow) {
    redirect(
      `/house/${id}/expenses`
    );
  }

  const {
    expense_splits: splitsData,
    ...expense
  } = expenseRow;

  const isForeign =
    isForeignCurrency(
      expense.original_currency,
      house.base_currency
    );


  const splits: {
    member_id: string;
    amount_owed: number | string;
  }[] =
    splitsData ?? [];

  // =========================================
  // PERMISSION
  // =========================================

  const canManageExpense =
    house.created_by === user.id ||
    expense.created_by ===
      user.id;

  // =========================================
  // DEPENDENT LOOKUPS (parallel)
  // =========================================
  //
  // Custom category label, recurring source,
  // itemized items (item splits embedded) and the
  // private receipt URL each depend on the expense.

  const builtInLabel =
    builtInCategoryLabel(
      expense.category
    );

  const [
    customCategory,
    recurringSource,
    itemRows,
    receiptSignedUrl,
  ] = await Promise.all([
    builtInLabel
      ? Promise.resolve(null)
      : supabase
          .from("house_categories")
          .select(
            `
            name,
            emoji
            `
          )
          .eq("house_id", id)
          .ilike(
            "name",
            expense.category
          )
          .maybeSingle()
          .then(
            ({ data }) =>
              data as {
                name: string;
                emoji: string;
              } | null
          ),

    expense.recurring_bill_id
      ? supabase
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
          .maybeSingle()
          .then(
            ({ data }) =>
              (data ?? null) as {
                id: string;
                title: string;
                next_due_date: string;
                frequency: string;
                is_active: boolean;
              } | null
          )
      : Promise.resolve(null),

    expense.is_itemized
      ? supabase
          .from("expense_items")
          .select(
            `
            id,
            name,
            quantity,
            total_amount,
            original_total_amount,
            sort_order,
            expense_item_splits (
              item_id,
              member_id,
              amount_owed
            )
            `
          )
          .eq("expense_id", expenseId)
          .order("sort_order", {
            ascending: true,
          })
          .then(
            ({ data }) =>
              (data ?? []) as (ExpenseItem & {
                expense_item_splits:
                  | ExpenseItemSplit[]
                  | null;
              })[]
          )
      : Promise.resolve([]),

    expense.receipt_url
      ? supabase.storage
          .from("receipts")
          .createSignedUrl(
            expense.receipt_url,
            60 * 10
          )
          .then(
            ({ data }) =>
              data?.signedUrl ?? null
          )
      : Promise.resolve(null),
  ]);

  // =========================================
  // CATEGORY LABEL
  // =========================================

  let resolvedCategoryLabel =
    builtInLabel;

  if (
    !resolvedCategoryLabel &&
    customCategory
  ) {
    resolvedCategoryLabel =
      `${customCategory.emoji} ${customCategory.name}`;
  }

  if (!resolvedCategoryLabel) {
    resolvedCategoryLabel =
      expense.category
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map(
          (word: string) =>
            word.charAt(0).toUpperCase() +
            word.slice(1)
        )
        .join(" ");
  }

  const categoryDisplay =
    resolvedCategoryLabel ||
    "Other";

  // =========================================
  // MEMBERS
  // =========================================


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
  // ITEMIZED EXPENSE DATA
  // =========================================

  const expenseItems: ExpenseItem[] =
    itemRows.map(
      (item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        total_amount:
          item.total_amount,
        original_total_amount:
          item.original_total_amount ??
          null,
        sort_order:
          item.sort_order,
      })
    );

  const expenseItemSplits: ExpenseItemSplit[] =
    itemRows.flatMap(
      (item) =>
        item.expense_item_splits ?? []
    );

  // =========================================
  // COMMENTS
  // =========================================

  const comments =
    commentsData ?? [];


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
            {categoryDisplay}
          </p>

          {expense.is_itemized && (
            <span className="mt-3 inline-flex rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--accent)]">
              Itemized expense
            </span>
          )}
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

          {isForeign && (
            <div className="mt-2 rounded-[12px] bg-[var(--surface-raised)] px-3 py-2.5">
              <p
                className="text-xs font-medium text-[var(--text-secondary)]"
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                Originally{" "}
                {formatMoney(
                  Number(
                    expense.original_amount
                  ),
                  expense.original_currency
                )}
                <CurrencyBadge
                  code={
                    expense.original_currency
                  }
                />
              </p>

              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Rate: 1{" "}
                {expense.original_currency} ={" "}
                {Number(
                  expense.fx_rate
                )}{" "}
                {house.base_currency}. This
                rate was saved with the expense
                and is never recalculated.
              </p>
            </div>
          )}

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
            value={categoryDisplay}
          />

          <DetailRow
            label="Split method"
            value={
              expense.is_itemized
                ? "Itemized"
                : formatSplitMethod(
                    expense.split_method
                  )
            }
            last
          />
        </section>

        {/* ITEMIZED BREAKDOWN */}

        {expense.is_itemized && (
          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Items
              </h2>

              <span className="text-xs text-[var(--text-muted)]">
                {expenseItems.length}{" "}
                {expenseItems.length === 1
                  ? "item"
                  : "items"}
              </span>
            </div>

            {expenseItems.length === 0 ? (
              <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
                <p className="text-sm text-[var(--text-muted)]">
                  No item details found.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {expenseItems.map(
                  (item) => {
                    const itemAssignments =
                      expenseItemSplits.filter(
                        (split) =>
                          split.item_id ===
                          item.id
                      );

                    return (
                      <div
                        key={item.id}
                        className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]"
                      >
                        <div className="flex items-start justify-between gap-4 px-4 py-4">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">
                              {item.name}
                            </p>

                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              Quantity{" "}
                              {Number(
                                item.quantity
                              ).toFixed(
                                Number(
                                  item.quantity
                                ) % 1 ===
                                  0
                                  ? 0
                                  : 2
                              )}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                          <p
                            className="text-sm font-semibold"
                            style={{
                              fontVariantNumeric:
                                "tabular-nums",
                            }}
                          >
                            {money(
                              Number(
                                item.total_amount
                              )
                            )}
                          </p>

                          {isForeign &&
                            item.original_total_amount !==
                              null && (
                              <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                                {formatMoney(
                                  Number(
                                    item.original_total_amount
                                  ),
                                  expense.original_currency
                                )}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-[var(--border)]">
                          {itemAssignments.length ===
                          0 ? (
                            <div className="px-4 py-3">
                              <p className="text-xs text-[var(--text-muted)]">
                                No roommate assignments found.
                              </p>
                            </div>
                          ) : (
                            itemAssignments.map(
                              (
                                assignment,
                                index
                              ) => {
                                const name =
                                  memberMap.get(
                                    assignment.member_id
                                  ) ||
                                  "Unknown";

                                return (
                                  <div
                                    key={`${item.id}-${assignment.member_id}`}
                                    className={`flex items-center gap-3 px-4 py-3 ${
                                      index > 0
                                        ? "border-t border-[var(--border)]"
                                        : ""
                                    }`}
                                  >
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[10px] font-semibold text-[var(--text-secondary)]">
                                      {initials(
                                        name
                                      )}
                                    </div>

                                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--text-secondary)]">
                                      {name}
                                    </span>

                                    <span
                                      className="shrink-0 text-xs font-semibold"
                                      style={{
                                        fontVariantNumeric:
                                          "tabular-nums",
                                      }}
                                    >
                                      {money(
                                        Number(
                                          assignment.amount_owed
                                        )
                                      )}
                                    </span>
                                  </div>
                                );
                              }
                            )
                          )}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </section>
        )}

        {/* SPLIT BREAKDOWN */}

        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              {expense.is_itemized
                ? "Final share by roommate"
                : "Split breakdown"}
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
                    <SubmitButton
                      className="text-xs font-medium text-[var(--danger)]"
                      pendingText="Deleting..."
                    >
                      Delete
                    </SubmitButton>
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
              {expense.is_itemized
                ? "Copy details, items and roommate assignments"
                : "Copy details and split"}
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