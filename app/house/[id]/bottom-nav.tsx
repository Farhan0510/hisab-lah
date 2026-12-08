"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function HomeIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V21h13V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </svg>
  );
}

function ExpensesIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="3"
        width="16"
        height="18"
        rx="2"
      />
      <path d="M8 8h8" />
      <path d="M8 12h8" />
      <path d="M8 16h5" />
    </svg>
  );
}

function BalancesIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 3l4 4-4 4" />
      <path d="M3 7h18" />
      <path d="M7 21l-4-4 4-4" />
      <path d="M21 17H3" />
    </svg>
  );
}

function ActivityIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
      />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export default function BottomNav({
  houseId,
}: {
  houseId: string;
}) {
  const pathname = usePathname();

  const items = [
    {
      label: "Home",
      href: `/house/${houseId}`,
      active:
        pathname ===
        `/house/${houseId}`,
      icon: <HomeIcon />,
    },
    {
      label: "Expenses",
      href: `/house/${houseId}/expenses`,
      active:
        pathname ===
          `/house/${houseId}/expenses` ||
        pathname.startsWith(
          `/house/${houseId}/expenses/`
        ),
      icon: <ExpensesIcon />,
    },
    {
      label: "Balances",
      href: `/house/${houseId}/balances`,
      active:
        pathname ===
          `/house/${houseId}/balances` ||
        pathname.startsWith(
          `/house/${houseId}/pay/`
        ),
      icon: <BalancesIcon />,
    },
    {
      label: "Activity",
      href: `/house/${houseId}/activity`,
      active:
        pathname ===
          `/house/${houseId}/activity` ||
        pathname.startsWith(
          `/house/${houseId}/settlements/`
        ),
      icon: <ActivityIcon />,
    },
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--border)] bg-[rgba(11,13,16,0.88)] backdrop-blur-xl">
      <div
        className="mx-auto grid max-w-md grid-cols-5 items-end pt-2"
        style={{
          paddingBottom:
            "max(10px, env(safe-area-inset-bottom))",
          paddingLeft:
            "max(8px, env(safe-area-inset-left))",
          paddingRight:
            "max(8px, env(safe-area-inset-right))",
        }}
      >
        {/* HOME */}

        <Link
          href={items[0].href}
          aria-label="Home"
          className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
            items[0].active
              ? "text-[var(--accent)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          {items[0].icon}

          <span className="text-[10px] font-medium">
            Home
          </span>

          {items[0].active && (
            <span className="absolute bottom-0 h-[2px] w-5 rounded-full bg-[var(--accent)]" />
          )}
        </Link>

        {/* EXPENSES */}

        <Link
          href={items[1].href}
          aria-label="Expenses"
          className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
            items[1].active
              ? "text-[var(--accent)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          {items[1].icon}

          <span className="text-[10px] font-medium">
            Expenses
          </span>

          {items[1].active && (
            <span className="absolute bottom-0 h-[2px] w-5 rounded-full bg-[var(--accent)]" />
          )}
        </Link>

        {/* ADD */}

        <Link
          href={`/house/${houseId}/expenses/new`}
          aria-label="Add expense"
          className="flex flex-col items-center justify-end"
        >
          <div className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full border-[5px] border-[var(--background)] bg-[var(--accent)] text-[#0b0d10] shadow-[0_12px_30px_rgba(114,211,145,0.28)] transition active:scale-95">
            <PlusIcon />
          </div>

          <span className="mt-1 text-[10px] font-medium text-[var(--text-muted)]">
            Add
          </span>
        </Link>

        {/* BALANCES */}

        <Link
          href={items[2].href}
          aria-label="Balances"
          className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
            items[2].active
              ? "text-[var(--accent)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          {items[2].icon}

          <span className="text-[10px] font-medium">
            Balances
          </span>

          {items[2].active && (
            <span className="absolute bottom-0 h-[2px] w-5 rounded-full bg-[var(--accent)]" />
          )}
        </Link>

        {/* ACTIVITY */}

        <Link
          href={items[3].href}
          aria-label="Activity"
          className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
            items[3].active
              ? "text-[var(--accent)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          {items[3].icon}

          <span className="text-[10px] font-medium">
            Activity
          </span>

          {items[3].active && (
            <span className="absolute bottom-0 h-[2px] w-5 rounded-full bg-[var(--accent)]" />
          )}
        </Link>
      </div>
    </nav>
  );
}