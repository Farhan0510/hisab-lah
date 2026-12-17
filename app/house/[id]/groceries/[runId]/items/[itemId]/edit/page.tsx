import Link from "next/link";
import { currencySymbol } from "@/lib/currency";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import GroceryMemberSelector from "../../../../grocery-member-selector";
import {
  updateGroceryItem,
} from "../../../actions";
import SubmitButton from "@/components/submit-button";

export default async function EditGroceryItemPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
    runId: string;
    itemId: string;
  }>;
  searchParams: Promise<{
    error?: string;
  }>;
}) {
  const {
    id,
    runId,
    itemId,
  } = await params;

  const query =
    await searchParams;

  const supabase =
    await createClient();

  // These need only the route ids, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user, and nothing is used until
  // the run and item are confirmed to be in this house.
  const [
    {
      data: { user },
    },
    {
      data: membersData,
    },
    {
      data: run,
    },
    {
      data: runMemberRows,
    },
    {
      data: item,
    },
    {
      data: assignmentRows,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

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
        status,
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
        amount
        `
      )
      .eq("id", itemId)
      .eq(
        "grocery_run_id",
        runId
      )
      .maybeSingle(),

    supabase
      .from(
        "grocery_item_members"
      )
      .select("member_id")
      .eq(
        "grocery_item_id",
        itemId
      ),
  ]);

  if (!user) {
    redirect("/login");
  }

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

  if (!run) {
    redirect(
      `/house/${id}/groceries`
    );
  }

  if (
    run.status !==
    "draft"
  ) {
    redirect(
      `/house/${id}/groceries/${runId}`
    );
  }

  const runMemberIds =
    new Set(
      (
        runMemberRows ?? []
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

  if (!item) {
    redirect(
      `/house/${id}/groceries/${runId}`
    );
  }

  const selectedIds =
    (
      assignmentRows ?? []
    ).map(
      (row) =>
        row.member_id
    );

  const action =
    updateGroceryItem.bind(
      null,
      id,
      runId,
      itemId
    );

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md pb-12">
        <Link
          href={`/house/${id}/groceries/${runId}`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)]"
        >
          ← Grocery run
        </Link>

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {run.title}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Edit item
          </h1>
        </header>

        {query.error && (
          <div className="mt-5 rounded-[16px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3.5">
            <p className="text-sm text-[var(--danger)]">
              {query.error}
            </p>
          </div>
        )}

        <form
          action={action}
          className="mt-6 space-y-5"
        >
          <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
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
              defaultValue={
                item.name
              }
              className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
            />

            <div className="mt-4 grid grid-cols-2 gap-3">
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
                  required
                  defaultValue={
                    Number(
                      item.quantity
                    )
                  }
                  className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="amount"
                  className="text-xs font-medium text-[var(--text-muted)]"
                >
                  Line total ({currencySymbol(run.currency)})
                </label>

                <input
                  id="amount"
                  name="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  defaultValue={
                    Number(
                      item.amount
                    ).toFixed(2)
                  }
                  className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Who shares this item?
            </h2>

            <div className="mt-3">
              <GroceryMemberSelector
                members={
                  participants
                }
                defaultSelectedIds={
                  selectedIds
                }
                currentMemberId={
                  currentMember.id
                }
              />
            </div>
          </section>

          <SubmitButton
            className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10]"
            pendingText="Saving..."
          >
            Save item
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}