import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import CategoryForm from "./category-form";
import { deleteCategory } from "./actions";
import SubmitButton from "@/components/submit-button";

export default async function CategoriesPage({
  params,
  searchParams,
}: {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    deleteError?: string;
  }>;
}) {
  const { id } =
    await params;

  const query =
    await searchParams;

  const supabase =
    await createClient();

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
      data: membersData,
    },
    {
      data:
        categoriesData,
    },
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select(
        `
        id,
        name,
        created_by
        `
      )
      .eq("id", id)
      .maybeSingle(),

    supabase
      .from("house_members")
      .select("id, user_id")
      .eq("house_id", id),

    supabase
      .from("house_categories")
      .select(
        `
        id,
        name,
        emoji,
        created_by,
        created_at
        `
      )
      .eq("house_id", id)
      .order("name"),
  ]);

  if (!user) {
    redirect("/login");
  }

  if (!house) {
    redirect("/dashboard");
  }

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
  const membership = (
    membersData ?? []
  ).find(
    (member) =>
      member.user_id ===
      user.id
  );

  if (!membership) {
    redirect("/dashboard");
  }
  const categories =
    categoriesData ?? [];

  const isOwner =
    house.created_by ===
    user.id;

  return (
    <main className="min-h-screen bg-[var(--background)] px-5 pb-10 pt-7 text-[var(--text-primary)]">
      <div className="mx-auto max-w-md">
        <Link
          href={`/house/${id}/settings`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
        >
          ← Back
        </Link>

        <header className="mt-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">
            {house.name}
          </p>

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Expense categories
          </h1>

          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Add custom categories for your house expenses.
          </p>
        </header>

        {query.deleteError && (
          <div className="mt-5 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--danger)]">
              {query.deleteError}
            </p>
          </div>
        )}

        <section className="mt-7">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Add category
          </p>

          <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <CategoryForm
              houseId={id}
            />
          </div>
        </section>

        <section className="mt-7">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Custom categories
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {categories.length}{" "}
                {categories.length ===
                1
                  ? "category"
                  : "categories"}
              </p>
            </div>
          </div>

          {categories.length ===
          0 ? (
            <div className="rounded-[18px] border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
              <p className="text-2xl">
                🏷️
              </p>

              <p className="mt-3 text-sm font-medium">
                No custom categories yet
              </p>

              <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                Add categories like
                Mamak, Outing,
                Grab or Snacks.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {categories.map(
                (
                  category,
                  index
                ) => {
                  const canDelete =
                    isOwner ||
                    category.created_by ===
                      user.id;

                  return (
                    <div
                      key={
                        category.id
                      }
                      className={`flex items-center gap-3 px-4 py-4 ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--surface-raised)] text-xl">
                        {
                          category.emoji
                        }
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {
                            category.name
                          }
                        </p>

                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Custom
                        </p>
                      </div>

                      {canDelete && (
                        <form
                          action={async () => {
                            "use server";

                            const result =
                              await deleteCategory(
                                id,
                                category.id
                              );

                            if (
                              result?.error
                            ) {
                              redirect(
                                `/house/${id}/settings/categories?deleteError=${encodeURIComponent(
                                  result.error
                                )}`
                              );
                            }

                            redirect(
                              `/house/${id}/settings/categories`
                            );
                          }}
                        >
                          <SubmitButton
                            className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-medium text-[var(--danger)] transition hover:bg-[var(--surface-hover)]"
                            pendingText="Deleting..."
                          >
                            Delete
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  );
                }
              )}
            </div>
          )}
        </section>

        <section className="mt-7 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Built-in categories
          </p>

          <p className="mt-2 text-xs leading-6 text-[var(--text-secondary)]">
            🏠 Rent · ⚡ Electricity · 💧 Water · 📶 Wi-Fi · 🍔 Food · 🛒 Groceries · 🚗 Transport · 🧹 Household · 📦 Other
          </p>
        </section>
      </div>
    </main>
  );
}