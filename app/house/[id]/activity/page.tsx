import Link from "next/link";
import { signAvatarUrls } from "@/lib/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import BottomNav from "../bottom-nav";

type AuditLog = {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  description: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type ActivityFilter =
  | "all"
  | "expenses"
  | "payments"
  | "recurring"
  | "house";

function activityIcon(
  entityType: string,
  action: string
) {
  if (entityType === "expense") {
    if (action === "delete") return "🗑️";
    if (action === "update") return "✏️";
    return "🧾";
  }

  if (entityType === "settlement") {
  if (action === "delete") return "↩️";
  if (action === "confirm") return "✅";
  if (action === "reject") return "❌";
  return "💸";
}

  if (entityType === "recurring_bill") {
    if (action === "pause") return "⏸️";
    if (action === "resume") return "▶️";
    if (action === "delete") return "🗑️";
    if (action === "update") return "✏️";
    return "🔁";
  }

  if (entityType === "house_member") {
    if (action === "delete") return "👋";
    if (action === "rename") return "✏️";
    if (action === "claim") return "✅";
    return "👤";
  }

  if (entityType === "house") {
    return "🏠";
  }

  return "•";
}

function isItemizedExpenseLog(
  log: AuditLog
) {
  if (
    log.entity_type !==
    "expense"
  ) {
    return false;
  }

  const metadata =
    log.metadata;

  if (!metadata) {
    return false;
  }

  if (
    metadata.isItemized ===
    true
  ) {
    return true;
  }

  if (
    metadata.splitMethod ===
    "itemized"
  ) {
    return true;
  }

  const after =
    metadata.after;

  if (
    after &&
    typeof after ===
      "object" &&
    !Array.isArray(after)
  ) {
    const afterRecord =
      after as Record<
        string,
        unknown
      >;

    if (
      afterRecord.isItemized ===
        true ||
      afterRecord.splitMethod ===
        "itemized"
    ) {
      return true;
    }
  }

  return false;
}

function activityLabel(
  log: AuditLog
) {
  const {
    entity_type:
      entityType,
    action,
  } = log;

  if (entityType === "expense") {
    const itemized =
      isItemizedExpenseLog(
        log
      );

    if (action === "create") {
      return itemized
        ? "Itemized expense added"
        : "Expense added";
    }

    if (action === "update") {
      return itemized
        ? "Itemized expense updated"
        : "Expense updated";
    }

    if (action === "delete") {
      return itemized
        ? "Itemized expense deleted"
        : "Expense deleted";
    }

    return itemized
      ? "Itemized expense"
      : "Expense";
  }

  if (entityType === "settlement") {
    if (action === "create") return "Payment submitted";
    if (action === "confirm") return "Payment confirmed";
    if (action === "reject") return "Payment rejected";
    if (action === "delete") return "Payment deleted";
    return "Payment";
  }

  if (entityType === "recurring_bill") {
    if (action === "create") return "Recurring bill added";
    if (action === "update") return "Recurring bill updated";
    if (action === "pause") return "Recurring bill paused";
    if (action === "resume") return "Recurring bill resumed";
    if (action === "delete") return "Recurring bill deleted";
    return "Recurring bill";
  }

  if (entityType === "house_member") {
    if (action === "create") return "Roommate added";
    if (action === "rename") return "Roommate renamed";
    if (action === "delete") return "Roommate removed";
    if (action === "claim") return "Roommate joined";
    return "Roommate";
  }

  if (entityType === "house") {
    if (action === "rename") return "House renamed";
    return "House";
  }

  return "Activity";
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function initials(
  name: string
) {
  const parts =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean);

  if (
    parts.length === 0
  ) {
    return "?";
  }

  if (
    parts.length === 1
  ) {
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

function isValidFilter(
  value: string
): value is ActivityFilter {
  return [
    "all",
    "expenses",
    "payments",
    "recurring",
    "house",
  ].includes(value);
}

function matchesFilter(
  log: AuditLog,
  filter: ActivityFilter
) {
  if (filter === "all") {
    return true;
  }

  if (filter === "expenses") {
    return log.entity_type === "expense";
  }

  if (filter === "payments") {
    return log.entity_type === "settlement";
  }

  if (filter === "recurring") {
    return log.entity_type === "recurring_bill";
  }

  if (filter === "house") {
    return (
      log.entity_type === "house" ||
      log.entity_type === "house_member"
    );
  }

  return true;
}

const filters: {
  value: ActivityFilter;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "expenses", label: "Expenses" },
  { value: "payments", label: "Payments" },
  { value: "recurring", label: "Recurring" },
  { value: "house", label: "House" },
];

export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    filter?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;

  const requestedFilter =
    query.filter || "all";

  const activeFilter: ActivityFilter =
    isValidFilter(requestedFilter)
      ? requestedFilter
      : "all";

  const supabase = await createClient();

  // =========================================
  // LOAD DATA (one round trip)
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
    membersResult,
    auditLogsResult,
    expensesResult,
    settlementsResult,
    recurringBillsResult,
  ] = await Promise.all([
    supabase.auth.getUser(),

    supabase
      .from("houses")
      .select("id, name")
      .eq("id", id)
      .single(),

    supabase
      .from("house_members")
      .select(
        `
        id,
        user_id,
        display_name
        `
      )
      .eq("house_id", id),

    supabase
      .from("audit_logs")
      .select(
        `
        id,
        user_id,
        action,
        entity_type,
        entity_id,
        description,
        metadata,
        created_at
        `
      )
      .eq("house_id", id)
      .order("created_at", {
        ascending: false,
      })
      .limit(100),

    supabase
      .from("expenses")
      .select("id")
      .eq("house_id", id),

    supabase
      .from("settlements")
      .select("id")
      .eq("house_id", id),

    supabase
      .from("recurring_bills")
      .select("id")
      .eq("house_id", id),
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

  const members =
    membersResult.data ?? [];

  // =========================================
  // VERIFY MEMBERSHIP
  // =========================================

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

  const auditLogs =
    (auditLogsResult.data ?? []) as AuditLog[];

  const expenses =
    expensesResult.data ?? [];

  const settlements =
    settlementsResult.data ?? [];

  const recurringBills =
    recurringBillsResult.data ?? [];

  // =========================================
  // FILTERED LOGS
  // =========================================

  const filteredLogs =
    auditLogs.filter((log) =>
      matchesFilter(
        log,
        activeFilter
      )
    );

  // =========================================
  // MEMBER NAME LOOKUP
  // =========================================

  const userNameMap = new Map<
    string,
    string
  >();

  for (const member of members) {
    if (member.user_id) {
      userNameMap.set(
        member.user_id,
        member.display_name
      );
    }
  }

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

  const avatarUrlByUserId =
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
      avatarProfiles.map(
        (profile) =>
          profile.avatar_url
      )
    );

  for (
    const profile
    of avatarProfiles
  ) {
    if (!profile.avatar_url) {
      continue;
    }

    const signedUrl =
      signedAvatarUrls.get(
        profile.avatar_url
      );

    if (signedUrl) {
      avatarUrlByUserId.set(
        profile.id,
        signedUrl
      );
    }
  }

  // =========================================
  // CURRENT ENTITY LOOKUPS
  // =========================================

  const expenseIds = new Set(
    expenses.map(
      (expense) => expense.id
    )
  );

  const settlementIds = new Set(
    settlements.map(
      (settlement) =>
        settlement.id
    )
  );

  const recurringBillIds = new Set(
    recurringBills.map(
      (bill) => bill.id
    )
  );

  function getActivityHref(
    log: AuditLog
  ) {
    if (!log.entity_id) {
      return null;
    }

    if (
      log.entity_type === "expense" &&
      expenseIds.has(log.entity_id)
    ) {
      return `/house/${id}/expenses/${log.entity_id}`;
    }

    if (
      log.entity_type === "settlement" &&
      settlementIds.has(log.entity_id)
    ) {
      return `/house/${id}/settlements/${log.entity_id}`;
    }

    if (
      log.entity_type === "recurring_bill" &&
      recurringBillIds.has(log.entity_id)
    ) {
      return `/house/${id}/recurring/${log.entity_id}`;
    }

    return null;
  }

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

          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em]">
            Activity
          </h1>

          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Changes made by everyone in the house.
          </p>
        </header>

        {/* FILTERS */}

        <div className="mt-6 overflow-x-auto">
          <div className="flex min-w-max gap-2 pb-1">
            {filters.map(
              (filter) => {
                const selected =
                  activeFilter ===
                  filter.value;

                const href =
                  filter.value === "all"
                    ? `/house/${id}/activity`
                    : `/house/${id}/activity?filter=${filter.value}`;

                return (
                  <Link
                    key={
                      filter.value
                    }
                    href={href}
                    className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    {
                      filter.label
                    }
                  </Link>
                );
              }
            )}
          </div>
        </div>

        {/* SUMMARY */}

        <section className="mt-5 flex items-center justify-between rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              Showing
            </p>

            <p className="mt-1 text-xl font-semibold">
              {filteredLogs.length}
            </p>
          </div>

          <div className="text-right">
            <p className="text-xs text-[var(--text-muted)]">
              Filter
            </p>

            <p className="mt-1 text-sm font-medium">
              {
                filters.find(
                  (filter) =>
                    filter.value ===
                    activeFilter
                )?.label
              }
            </p>
          </div>
        </section>

        {/* ACTIVITY */}

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
              Recent activity
            </h2>

            <span className="text-xs text-[var(--text-muted)]">
              Latest 100
            </span>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-raised)] text-xl">
                {activeFilter === "expenses"
                  ? "🧾"
                  : activeFilter === "payments"
                  ? "💸"
                  : activeFilter === "recurring"
                  ? "🔁"
                  : activeFilter === "house"
                  ? "🏠"
                  : "📋"}
              </div>

              <p className="mt-4 font-semibold">
                {activeFilter === "all"
                  ? "No recorded activity yet"
                  : "No matching activity"}
              </p>

              <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
                {activeFilter === "all"
                  ? "New expenses, payments and house changes will appear here."
                  : "Activity in this category will appear here when something changes."}
              </p>

              <Link
                href={
                  activeFilter === "payments"
                    ? `/house/${id}/settlements/new`
                    : activeFilter === "recurring"
                    ? `/house/${id}/recurring/new`
                    : activeFilter === "house"
                    ? `/house/${id}/activity`
                    : `/house/${id}/expenses/new`
                }
                className="mt-5 inline-flex rounded-[14px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#0b0d10]"
              >
                {activeFilter === "payments"
                  ? "Record payment"
                  : activeFilter === "recurring"
                  ? "Add recurring bill"
                  : activeFilter === "house"
                  ? "View all activity"
                  : "Add expense"}
              </Link>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
              {filteredLogs.map(
                (
                  log,
                  index
                ) => {
                  const href =
                    getActivityHref(
                      log
                    );

                  const actorName =
                    log.user_id
                      ? userNameMap.get(
                          log.user_id
                        ) ||
                        "House member"
                      : "Former member";

                      const actorAvatar =
  log.user_id
    ? avatarUrlByUserId.get(
        log.user_id
      ) || null
    : null;

                  const row = (
                    <div
                      className={`flex items-start gap-3 px-4 py-4 transition ${
                        href
                          ? "hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)]"
                          : ""
                      } ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      }`}
                    >
                      {/* ICON */}

                      {/* ACTOR */}

<div className="relative h-10 w-10 shrink-0">
  <div className="h-10 w-10 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
    {actorAvatar ? (
      <img
        src={
          actorAvatar
        }
        alt={
          actorName
        }
        className="h-full w-full object-cover"
      />
    ) : (
      <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[var(--text-secondary)]">
        {initials(
          actorName
        )}
      </div>
    )}
  </div>

  <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--surface-raised)] text-[10px]">
    {activityIcon(
      log.entity_type,
      log.action
    )}
  </div>
</div>
                      {/* INFO */}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold">
                            {activityLabel(
                              log
                            )}
                          </p>

                          {href && (
                            <span className="shrink-0 text-[var(--text-muted)]">
                              ›
                            </span>
                          )}
                        </div>

                        <p className="mt-1 text-sm leading-5 text-[var(--text-secondary)]">
                          {
                            log.description
                          }
                        </p>

                        <p className="mt-2 text-xs text-[var(--text-muted)]">
                          {actorName}
                          {" · "}
                          {formatDate(
                            log.created_at
                          )}
                        </p>
                      </div>
                    </div>
                  );

                  if (href) {
                    return (
                      <Link
                        key={
                          log.id
                        }
                        href={
                          href
                        }
                        className="block"
                      >
                        {row}
                      </Link>
                    );
                  }

                  return (
                    <div
                      key={
                        log.id
                      }
                    >
                      {row}
                    </div>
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