import Link from "next/link";
import {
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  addGroceryItem,
  deleteGroceryItem,
  finishGroceryRun,
  deleteGroceryRun,
} from "./actions";
import GroceryMemberSelector from "../grocery-member-selector";
import FinishRateField from "./finish-rate-field";
import SubmitButton from "@/components/submit-button";


function formatDate(date: string) {
  return new Intl.DateTimeFormat(
    "en-MY",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  ).format(
    new Date(
      `${date}T12:00:00`
    )
  );
}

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
    parts[
      parts.length - 1
    ][0]
  }`.toUpperCase();
}

export default async function GroceryRunPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
    runId: string;
  }>;
  searchParams: Promise<{
    error?: string;
  }>;
}) {
  const {
    id,
    runId,
  } = await params;

  const query =
    await searchParams;

  const supabase =
    await createClient();

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user, and nothing is used
  // until the run is confirmed to be in this house.
  // Item assignments are embedded in the items query.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    { data: run },
    {
      data: runMemberRowsData,
    },
    { data: itemRows },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name, base_currency")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        display_name,
        user_id,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("grocery_runs")
      .select(
        `
        id,
        title,
        shopping_date,
        status,
        expense_id,
        created_by,
        created_at,
        currency
        `
      )
      .eq("id", runId)
      .eq("house_id", id)
      .maybeSingle(),

    supabase
      .from(
        "grocery_run_members"
      )
      .select("member_id")
      .eq(
        "grocery_run_id",
        runId
      ),

    supabase
      .from("grocery_items")
      .select(
        `
        id,
        name,
        quantity,
        amount,
        sort_order,
        created_at,
        grocery_item_members (
          grocery_item_id,
          member_id
        )
        `
      )
      .eq(
        "grocery_run_id",
        runId
      )
      .order("sort_order")
      .order("created_at"),
  ]);

  // =========================================
  // USER
  // =========================================

  if (!user) {
    redirect("/login");
  }

  // =========================================
  // HOUSE + MEMBERSHIP
  // =========================================

  if (!house) {
    redirect("/dashboard");
  }

  // Items are priced in the run's currency, which can differ
  // from the house currency.
  const money = (amount: number) =>
    formatMoney(
      amount,
      run?.currency ||
        house.base_currency
    );

  const houseMembers =
    membersData ?? [];

  const currentMember =
    houseMembers.find(
      (member) =>
        member.user_id ===
        user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // RUN
  // =========================================

  if (!run) {
    redirect(
      `/house/${id}/groceries`
    );
  }

  // =========================================
  // RUN PARTICIPANTS
  // =========================================

  const runMemberIds =
    new Set(
      (
        runMemberRowsData ??
        []
      ).map(
        (row) =>
          row.member_id
      )
    );

  const participants =
    houseMembers.filter(
      (member) =>
        runMemberIds.has(
          member.id
        )
    );

  // =========================================
  // ITEMS + ASSIGNMENTS
  // =========================================

  const items = (
    itemRows ?? []
  ).map((item) => ({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    amount: item.amount,
    sort_order:
      item.sort_order,
    created_at:
      item.created_at,
  }));

  const itemAssignments: {
    grocery_item_id: string;
    member_id: string;
  }[] = (
    itemRows ?? []
  ).flatMap(
    (item) =>
      item.grocery_item_members ??
      []
  );

  const memberMap =
    new Map(
      houseMembers.map(
        (member) => [
          member.id,
          member.display_name,
        ]
      )
    );

  const assignmentMap =
    new Map<
      string,
      string[]
    >();

  for (
    const assignment
    of itemAssignments
  ) {
    const existing =
      assignmentMap.get(
        assignment.grocery_item_id
      ) ?? [];

    existing.push(
      assignment.member_id
    );

    assignmentMap.set(
      assignment.grocery_item_id,
      existing
    );
  }

  const total =
    items.reduce(
      (
        sum,
        item
      ) =>
        sum +
        Number(
          item.amount
        ),
      0
    );

  const isDraft =
    run.status === "draft";

  const addAction =
    addGroceryItem.bind(
      null,
      id,
      runId
    );

  const finishAction =
    finishGroceryRun.bind(
      null,
      id,
      runId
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
            {house.name}
          </p>

          <div className="mt-1 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-[28px] font-semibold tracking-[-0.035em]">
                {run.title}
              </h1>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {formatDate(
                  run.shopping_date
                )}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isDraft && (
                <Link
                  href={`/house/${id}/groceries/${runId}/edit`}
                  className="mt-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[10px] font-medium text-[var(--text-secondary)]"
                >
                  Edit run
                </Link>
              )}

              <span
                className={`mt-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                  isDraft
                    ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                    : "bg-[var(--accent-soft)] text-[var(--accent)]"
                }`}
              >
                {isDraft
                  ? "Draft"
                  : "Completed"}
              </span>
            </div>
          </div>
        </header>

        {/* ERROR */}

        {query.error && (
          <div className="mt-5 rounded-[16px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3.5">
            <p className="text-sm text-[var(--danger)]">
              {query.error}
            </p>
          </div>
        )}

        {/* SUMMARY */}

        <section className="mt-6 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="grid grid-cols-3 divide-x divide-[var(--border)]">
            <div className="pr-3">
              <p className="text-xs text-[var(--text-muted)]">
                Items
              </p>

              <p className="mt-1.5 text-lg font-semibold">
                {items.length}
              </p>
            </div>

            <div className="px-3">
              <p className="text-xs text-[var(--text-muted)]">
                People
              </p>

              <p className="mt-1.5 text-lg font-semibold">
                {
                  participants.length
                }
              </p>
            </div>

            <div className="pl-3">
              <p className="text-xs text-[var(--text-muted)]">
                Total
              </p>

              <p
                className="mt-1.5 text-lg font-semibold"
                style={{
                  fontVariantNumeric:
                    "tabular-nums",
                }}
              >
                {money(total)}
              </p>
            </div>
          </div>
        </section>

        {/* PARTICIPANTS */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Run participants
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              Default sharing group
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {participants.map(
              (member) => (
                <div
                  key={member.id}
                  className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-1.5 pr-3"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-raised)] text-[9px] font-semibold text-[var(--text-secondary)]">
                    {initials(
                      member.display_name
                    )}
                  </div>

                  <span className="text-xs font-medium">
                    {
                      member.display_name
                    }
                  </span>
                </div>
              )
            )}
          </div>
        </section>

        {/* ITEMS */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Items
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              Assign per item
            </span>
          </div>

          {items.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-raised)] text-lg">
                🛒
              </div>

              <p className="mt-3 font-medium">
                No items yet
              </p>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Add the first item below.
              </p>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {items.map(
                (
                  item,
                  index
                ) => {
                  const assignedIds =
                    assignmentMap.get(
                      item.id
                    ) ?? [];

                  const assignedNames =
                    assignedIds.map(
                      (memberId) =>
                        memberMap.get(
                          memberId
                        ) ||
                        "Unknown"
                    );

                  const assignmentLabel =
                    assignedNames.length ===
                    participants.length
                      ? "Everyone"
                      : assignedNames.join(
                          ", "
                        );

                  return (
                    <div
                      key={item.id}
                      className={`px-4 py-4 ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--surface-raised)] text-base">
                          🛍️
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {
                              item.name
                            }
                          </p>

                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            Qty{" "}
                            {Number(
                              item.quantity
                            )}
                            {" · "}
                            {assignmentLabel ||
                              "Nobody"}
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
                                item.amount
                              )
                            )}
                          </p>

                          {isDraft && (
                            <div className="mt-1 flex justify-end gap-2">
                              <Link
                                href={`/house/${id}/groceries/${runId}/items/${item.id}/edit`}
                                className="text-[10px] font-medium text-[var(--accent)]"
                              >
                                Edit
                              </Link>

                              <form
                                action={deleteGroceryItem.bind(
                                  null,
                                  id,
                                  runId,
                                  item.id
                                )}
                              >
                                <SubmitButton
                                  className="text-[10px] font-medium text-[var(--danger)]"
                                  pendingText="Removing..."
                                >
                                  Remove
                                </SubmitButton>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>

        {/* ADD ITEM */}

        {isDraft && (
          <section className="mt-7">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Add item
            </h2>

            <form
              action={addAction}
              className="mt-3 space-y-4 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div>
                <label
                  htmlFor="name"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Item name
                </label>

                <input
                  id="name"
                  name="name"
                  type="text"
                  required
                  maxLength={160}
                  placeholder="e.g. Milk"
                  className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="quantity"
                    className="text-xs font-medium text-[var(--text-muted)]"
                  >
                    Quantity
                  </label>

                  <input
                    id="quantity"
                    name="quantity"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue="1"
                    required
                    className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="amount"
                    className="text-xs font-medium text-[var(--text-muted)]"
                  >
                    Line total ({currencySymbol(run.currency || house.base_currency)})
                  </label>

                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="0.00"
                    className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Who shares this item?
                  </p>

                  <span className="text-[10px] text-[var(--text-muted)]">
                    Everyone selected by default
                  </span>
                </div>

                <div className="mt-2">
                  <GroceryMemberSelector
                    members={
                      participants
                    }
                    defaultSelectedIds={
                      participants.map(
                        (member) =>
                          member.id
                      )
                    }
                    currentMemberId={
                      currentMember.id
                    }
                  />
                </div>
              </div>

              <SubmitButton
                className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
                pendingText="Adding..."
              >
                Add item
              </SubmitButton>
            </form>
          </section>
        )}

        {/* FINISH RUN */}

        {isDraft &&
          items.length > 0 && (
            <section className="mt-7">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Finish grocery run
              </h2>

              <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                Choose who paid. Hisab Lah will create one itemized expense using every item and roommate assignment above.
              </p>

              <form
                action={finishAction}
                className="mt-3 rounded-[18px] border border-[var(--accent)]/25 bg-[var(--surface)] p-4"
              >
                <label
                  htmlFor="payerId"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Who paid?
                </label>

                <select
                  id="payerId"
                  name="payerId"
                  required
                  defaultValue={
                    currentMember.id
                  }
                  className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none transition focus:border-[var(--accent)]"
                >
                  {houseMembers.map(
                    (member) => (
                      <option
                        key={
                          member.id
                        }
                        value={
                          member.id
                        }
                      >
                        {
                          member.display_name
                        }
                        {member.id ===
                        currentMember.id
                          ? " (You)"
                          : ""}
                      </option>
                    )
                  )}
                </select>

                {(run.currency ||
                  house.base_currency) !==
                  house.base_currency && (
                  <FinishRateField
                    baseCurrency={
                      house.base_currency
                    }
                    runCurrency={run.currency}
                    total={total}
                  />
                )}

                <div className="mt-4 rounded-[14px] bg-[var(--surface-raised)] px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-muted)]">
                      Expense total
                    </span>

                    <span className="text-sm font-semibold">
                      {money(total)}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-muted)]">
                      Items
                    </span>

                    <span className="text-xs font-medium">
                      {items.length}
                    </span>
                  </div>
                </div>

                <SubmitButton
                  className="mt-4 w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99]"
                  pendingText="Creating expense..."
                >
                  Finish & create expense
                </SubmitButton>

                <p className="mt-3 text-center text-[10px] leading-5 text-[var(--text-muted)]">
                  After completion, the generated expense becomes the source of truth for balances.
                </p>
              </form>
            </section>
          )}

        {isDraft && (
          <section className="mt-7">
            <form
              action={deleteGroceryRun.bind(
                null,
                id,
                runId
              )}
            >
              <SubmitButton
                className="w-full rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] py-3.5 text-sm font-semibold text-[var(--danger)] transition active:scale-[0.99]"
                pendingText="Deleting..."
              >
                Delete grocery run
              </SubmitButton>
            </form>

            <p className="mt-2 px-2 text-center text-[10px] leading-5 text-[var(--text-muted)]">
              Deletes this draft and all of its grocery items. Completed runs are kept as history.
            </p>
          </section>
        )}

        {!isDraft &&
          run.expense_id && (
            <Link
              href={`/house/${id}/expenses/${run.expense_id}`}
              className="mt-6 block rounded-[14px] bg-[var(--accent)] py-3.5 text-center text-sm font-semibold text-[#0b0d10]"
            >
              View generated expense
            </Link>
          )}
      </div>
    </main>
  );
}