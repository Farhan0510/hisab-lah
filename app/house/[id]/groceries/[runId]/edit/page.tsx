import Link from "next/link";
import { CURRENCIES } from "@/lib/currency";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import GroceryMemberSelector from "../../grocery-member-selector";
import {
  updateGroceryRun,
} from "../actions";
import SubmitButton from "@/components/submit-button";

export default async function EditGroceryRunPage({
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

  // These need only the route ids, so they run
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
      data: membersData,
    },
    {
      data: run,
    },
    {
      data: selectedRows,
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
  ]);

  if (!user) {
    redirect("/login");
  }

  if (!house) {
    redirect("/dashboard");
  }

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

  const selectedIds =
    (
      selectedRows ?? []
    ).map(
      (row) =>
        row.member_id
    );

  const action =
    updateGroceryRun.bind(
      null,
      id,
      runId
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
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Edit grocery run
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
          className="mt-6 space-y-6"
        >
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
              defaultValue={run.currency || house.base_currency}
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

          <section className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
            <div className="p-4">
              <label
                htmlFor="title"
                className="text-xs font-medium text-[var(--text-muted)]"
              >
                Grocery run name
              </label>

              <input
                id="title"
                name="title"
                type="text"
                required
                maxLength={120}
                defaultValue={
                  run.title
                }
                className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="border-t border-[var(--border)] p-4">
              <label
                htmlFor="shoppingDate"
                className="text-xs font-medium text-[var(--text-muted)]"
              >
                Shopping date
              </label>

              <input
                id="shoppingDate"
                name="shoppingDate"
                type="date"
                required
                defaultValue={
                  run.shopping_date
                }
                className="mt-2 w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-3 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Participants
            </h2>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              A participant cannot be removed while they are still assigned to an existing item.
            </p>

            <div className="mt-3">
              <GroceryMemberSelector
                members={
                  members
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
            Save grocery run
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}