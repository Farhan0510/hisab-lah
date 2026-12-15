import Link from "next/link";
import CurrencyBadge, {
  isForeignCurrency,
} from "../currency-badge";
import { formatMoney } from "@/lib/currency";
import { signAvatarUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";

function categoryEmoji(category: string) {
  const icons: Record<string, string> = {
    rent: "🏠",
    electricity: "⚡",
    water: "💧",
    wifi: "📶",
    food: "🍔",
    groceries: "🛒",
    transport: "🚗",
    household: "🧹",
    other: "📦",
  };

  return icons[category] || "📦";
}

function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    rent: "Rent",
    electricity: "Electricity",
    water: "Water",
    wifi: "Wi-Fi",
    food: "Food",
    groceries: "Groceries",
    transport: "Transport",
    household: "Household",
    other: "Other",
  };

  return labels[category] || category;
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
    parts[parts.length - 1][0]
  }`.toUpperCase();
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat(
    "en-MY",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  ).format(
    new Date(`${date}T12:00:00`)
  );
}

function SearchIcon() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle
        cx="11"
        cy="11"
        r="7"
      />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    q?: string;
    category?: string;
    payer?: string;
    month?: string;
  }>;
}) {
  const { id } = await params;
  const filters = await searchParams;

  const supabase =
    await createClient();

  // =========================================
  // FILTER VALUES
  // =========================================

  const searchText =
    filters.q?.trim() || "";

  const selectedCategory =
    filters.category || "";

  const selectedPayer =
    filters.payer || "";

  const selectedMonth =
    filters.month || "";

  const hasFilters =
    Boolean(
      searchText ||
        selectedCategory ||
        selectedPayer ||
        selectedMonth
    );

  // =========================================
  // EXPENSE QUERY
  // =========================================

  let expenseQuery =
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
        receipt_url,
        created_by,
        created_at,
        original_currency
        `
      )
      .eq("house_id", id);

  if (searchText) {
    expenseQuery =
      expenseQuery.ilike(
        "title",
        `%${searchText}%`
      );
  }

  if (selectedCategory) {
    expenseQuery =
      expenseQuery.eq(
        "category",
        selectedCategory
      );
  }

  if (selectedPayer) {
    expenseQuery =
      expenseQuery.eq(
        "paid_by",
        selectedPayer
      );
  }

  if (
    selectedMonth &&
    /^\d{4}-\d{2}$/.test(
      selectedMonth
    )
  ) {
    const [year, month] =
      selectedMonth
        .split("-")
        .map(Number);

    const nextMonth =
      month === 12
        ? {
            year: year + 1,
            month: 1,
          }
        : {
            year,
            month: month + 1,
          };

    const startDate =
      `${year}-${String(
        month
      ).padStart(
        2,
        "0"
      )}-01`;

    const nextDate =
      `${nextMonth.year}-${String(
        nextMonth.month
      ).padStart(
        2,
        "0"
      )}-01`;

    expenseQuery =
      expenseQuery
        .gte(
          "expense_date",
          startDate
        )
        .lt(
          "expense_date",
          nextDate
        );
  }

  // =========================================
  // DATA (one round trip)
  // =========================================
  //
  // These queries need only the house id and the
  // filters, so they run alongside the auth check;
  // RLS scopes each one to the signed-in user.

  const [
    {
      data: { user },
    },
    { data: house },
    {
      data: membersData,
    },
    {
      data: customCategoriesData,
    },
    {
      data: expensesData,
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
      .from("house_members")
      .select(
        "id, display_name, user_id"
      )
      .eq("house_id", id)
      .order("display_name"),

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

    expenseQuery
      .order(
        "expense_date",
        {
          ascending: false,
        }
      )
      .order(
        "created_at",
        {
          ascending: false,
        }
      ),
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
  // MEMBERS + VERIFY MEMBERSHIP
  // =========================================

  const members =
    membersData ?? [];

  // (house_id, user_id) is unique, so this matches
  // the previous `.eq("user_id", user.id)` lookup.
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
  // CUSTOM CATEGORIES
  // =========================================

  const customCategories =
    customCategoriesData ?? [];

  const customCategoryMap =
    new Map(
      customCategories.map(
        (category) => [
          category.name
            .trim()
            .toLowerCase(),
          {
            name:
              category.name,
            emoji:
              category.emoji,
          },
        ]
      )
    );


      // =========================================
  // MEMBER AVATARS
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

  let avatarProfiles: {
    id: string;
    avatar_url: string | null;
  }[] = [];

  if (
    linkedUserIds.length > 0
  ) {
    const {
      data: avatarProfileData,
    } = await supabase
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
      );

    avatarProfiles =
      avatarProfileData ?? [];
  }

  const avatarPathByUserId =
    new Map(
      avatarProfiles.map(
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

  const expenses =
    expensesData ?? [];

  // =========================================
  // TOTAL
  // =========================================

  const totalSpent =
    expenses.reduce(
      (sum, expense) =>
        sum +
        Number(
          expense.amount
        ),
      0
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

          <div className="mt-1 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-semibold tracking-[-0.035em]">
                Expenses
              </h1>

              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {expenses.length}{" "}
                {expenses.length === 1
                  ? "expense"
                  : "expenses"}
                {hasFilters
                  ? " found"
                  : ""}
              </p>
            </div>

            <Link
              href={`/house/${id}/expenses/new`}
              className="mb-1 flex h-10 items-center rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[#0b0d10] transition active:scale-95"
            >
              + Add
            </Link>
          </div>
        </header>

        {/* GROCERIES SHORTCUT */}

        <Link
          href={`/house/${id}/groceries`}
          className="mt-5 flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4 transition hover:bg-[var(--surface-hover)] active:scale-[0.99]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg">
            🛒
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              Groceries
            </p>

            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
              Split shopping items by roommate, then create one itemized expense.
            </p>
          </div>

          <span className="shrink-0 text-[var(--accent)]">
            ›
          </span>
        </Link>

        {/* FILTER AREA */}

        <form
          method="get"
          className="mt-6"
        >
          {/* SEARCH */}

          <div className="flex items-center rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 transition focus-within:border-[var(--border-strong)]">
            <span className="shrink-0 text-[var(--text-muted)]">
              <SearchIcon />
            </span>

            <input
              type="search"
              name="q"
              defaultValue={
                searchText
              }
              placeholder="Search expenses..."
              className="min-w-0 flex-1 bg-transparent px-3 py-3.5 text-sm outline-none"
            />
          </div>

          {/* FILTER CONTROLS */}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <select
              name="category"
              defaultValue={
                selectedCategory
              }
              className="min-w-0 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-sm text-[var(--text-secondary)] outline-none"
            >
              <option value="">
                All categories
              </option>

              <option value="rent">
                Rent
              </option>

              <option value="electricity">
                Electricity
              </option>

              <option value="water">
                Water
              </option>

              <option value="wifi">
                Wi-Fi
              </option>

              <option value="food">
                Food
              </option>

              <option value="groceries">
                Groceries
              </option>

              <option value="transport">
                Transport
              </option>

              <option value="household">
                Household
              </option>

              <option value="other">
                Other
              </option>

              {customCategories.length >
                0 && (
                <optgroup label="Custom categories">
                  {customCategories.map(
                    (
                      customCategory
                    ) => (
                      <option
                        key={
                          customCategory.id
                        }
                        value={customCategory.name
                          .trim()
                          .toLowerCase()}
                      >
                        {
                          customCategory.emoji
                        }{" "}
                        {
                          customCategory.name
                        }
                      </option>
                    )
                  )}
                </optgroup>
              )}
            </select>

            <select
              name="payer"
              defaultValue={
                selectedPayer
              }
              className="min-w-0 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-sm text-[var(--text-secondary)] outline-none"
            >
              <option value="">
                Everyone
              </option>

              {members.map(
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
                  </option>
                )
              )}
            </select>
          </div>

          <div className="mt-2 flex gap-2">
            <input
              type="month"
              name="month"
              defaultValue={
                selectedMonth
              }
              className="min-w-0 flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-sm text-[var(--text-secondary)] outline-none"
            />

            <button
              type="submit"
              className="shrink-0 rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10] transition active:scale-95"
            >
              Apply
            </button>
          </div>

          {hasFilters && (
            <div className="mt-3 flex items-center justify-between">
              <p className="text-xs text-[var(--text-muted)]">
                Filters applied
              </p>

              <Link
                href={`/house/${id}/expenses`}
                className="text-xs font-medium text-[var(--accent)]"
              >
                Clear all
              </Link>
            </div>
          )}
        </form>

        {/* SUMMARY */}

        <section className="mt-5 flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              {hasFilters
                ? "Filtered spending"
                : "Total spending"}
            </p>

            <p
              className="mt-1 text-xl font-semibold tracking-[-0.02em]"
              style={{
                fontVariantNumeric:
                  "tabular-nums",
              }}
            >
              {money(
                totalSpent
              )}
            </p>
          </div>

          <div className="text-right">
            <p className="text-xs text-[var(--text-muted)]">
              Results
            </p>

            <p className="mt-1 text-xl font-semibold">
              {expenses.length}
            </p>
          </div>
        </section>

        {/* EXPENSES */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              {hasFilters
                ? "Results"
                : "All expenses"}
            </h2>

            {hasFilters && (
              <span className="text-xs text-[var(--text-muted)]">
                {
                  expenses.length
                }{" "}
                found
              </span>
            )}
          </div>

          {expenses.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-xl">
                🧾
              </div>

              <p className="mt-4 font-semibold">
                {hasFilters
                  ? "No matching expenses"
                  : "No expenses yet"}
              </p>

              <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
                {hasFilters
                  ? "Try changing or clearing your filters."
                  : "Add your first shared expense to start tracking spending."}
              </p>

              {hasFilters ? (
                <Link
                  href={`/house/${id}/expenses`}
                  className="mt-5 inline-flex rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] px-5 py-3 text-sm font-medium"
                >
                  Clear filters
                </Link>
              ) : (
                <Link
                  href={`/house/${id}/expenses/new`}
                  className="mt-5 inline-flex rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10]"
                >
                  Add expense
                </Link>
              )}
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {expenses.map(
                (
                  expense,
                  index
                ) => {
  const payerName =
    memberMap.get(
      expense.paid_by
    ) || "Unknown";

  const payerAvatar =
    avatarUrlByMemberId.get(
      expense.paid_by
    ) || null;

  const customCategory =
    customCategoryMap.get(
      expense.category
        .trim()
        .toLowerCase()
    );

  const displayCategoryEmoji =
    customCategory?.emoji ||
    categoryEmoji(
      expense.category
    );

  const displayCategoryLabel =
    customCategory?.name ||
    categoryLabel(
      expense.category
    );

  return (
    <Link
                    key={
                      expense.id
                    }
                    href={`/house/${id}/expenses/${expense.id}`}
                    className={`flex items-center gap-3 px-4 py-4 transition hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] ${
                      index > 0
                        ? "border-t border-[var(--border)]"
                        : ""
                    }`}
                  >
                    {/* CATEGORY ICON */}

                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-raised)] text-lg">
                      {displayCategoryEmoji}
                    </div>

                    {/* INFO */}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {
                            expense.title
                          }
                        </p>

                        {expense.receipt_url && (
                          <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                            Receipt
                          </span>
                        )}
                      </div>

                      <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                        {formatDate(
                          expense.expense_date
                        )}
                        {" · "}
                        {displayCategoryLabel}
                      </p>

                      <div className="mt-1 flex items-center gap-1.5">
  <Avatar
    name={payerName}
    url={payerAvatar}
    size="small"
  />

  <p className="truncate text-xs text-[var(--text-secondary)]">
    Paid by {payerName}
  </p>
</div>
                    </div>

                    {/* AMOUNT */}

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
                            expense.amount
                          )
                        )}
                        {isForeignCurrency(
                          expense.original_currency,
                          house.base_currency
                        ) && (
                          <CurrencyBadge
                            code={
                              expense.original_currency
                            }
                          />
                        )}
                      </p>
                    </div>

                    <span className="shrink-0 text-[var(--text-muted)]">
                      ›
                    </span>
                    </Link>
  );
}
              )}
            </div>
          )}
        </section>

        <BottomNav
          houseId={id}
        />
      </div>
    </main>
  );
}


function Avatar({
  name,
  url,
  size = "normal",
}: {
  name: string;
  url: string | null;
  size?: "small" | "normal";
}) {
  const sizeClass =
    size === "small"
      ? "h-5 w-5 text-[8px]"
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