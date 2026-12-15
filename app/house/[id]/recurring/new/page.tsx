import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import RecurringBillForm from "./recurring-bill-form";
import BottomNav from "../../bottom-nav";

export default async function NewRecurringBillPage({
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
  // These need only the house id, so they run
  // alongside the auth check; RLS scopes each one
  // to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    { data: membersData },
    {
      data: customCategoriesData,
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
        user_id
        `
      )
      .eq("house_id", id)
      .order("created_at"),

    supabase
      .from("house_categories")
      .select(
        `
        id,
        name,
        emoji
        `
      )
      .eq("house_id", id)
      .order("name"),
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
  // MEMBERS
  // =========================================

  const members =
    membersData ?? [];

  const currentMember =
    members.find(
      (member) =>
        member.user_id === user.id
    );

  if (!currentMember) {
    redirect("/dashboard");
  }

  // =========================================
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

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
          ← Back
        </Link>

        {/* HEADER */}

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Add recurring bill
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Save a regular household cost and its usual split.
          </p>
        </header>

        {/* FORM */}

        <RecurringBillForm
          currency={house.base_currency}
          houseId={id}
          members={members}
          customCategories={
            customCategories
          }
        />

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}