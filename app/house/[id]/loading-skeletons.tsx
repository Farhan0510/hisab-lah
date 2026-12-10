import type { ReactNode } from "react";

// Route-level loading skeletons. They mirror the page shells
// (px-5 pt-7, max-w-md, 18–22px cards) so navigation shows the
// layout immediately while the server fetches data.
//
// The bottom nav is passed in (see skeleton-bottom-nav.tsx)
// so skeletons without it do not ship the client nav code.

export function Bone({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-[var(--surface-raised)] motion-safe:animate-pulse ${className}`}
    />
  );
}

function Shell({
  children,
  nav,
}: {
  children: ReactNode;
  nav?: ReactNode;
}) {
  return (
    <main
      aria-busy="true"
      className="min-h-screen bg-[var(--background)] px-5 pb-8 pt-7 text-[var(--text-primary)]"
    >
      <span className="sr-only">
        Loading…
      </span>

      <div
        className={`mx-auto max-w-md ${
          nav ? "pb-28" : "pb-12"
        }`}
      >
        {children}
      </div>

      {nav}
    </main>
  );
}

function PageHeader() {
  return (
    <header className="flex items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <Bone className="h-3 w-20" />
        <Bone className="mt-2.5 h-7 w-44" />
      </div>

      <Bone className="h-10 w-10 shrink-0 rounded-full" />
    </header>
  );
}

function RowsCard({
  rows,
}: {
  rows: number;
}) {
  return (
    <div className="mt-3 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3.5 last:border-b-0"
        >
          <Bone className="h-9 w-9 shrink-0 rounded-full" />

          <div className="min-w-0 flex-1">
            <Bone className="h-3.5 w-2/3" />
            <Bone className="mt-2 h-3 w-1/3" />
          </div>

          <Bone className="h-4 w-14 shrink-0" />
        </div>
      ))}
    </div>
  );
}

function SectionLabel() {
  return <Bone className="mt-7 h-3 w-24" />;
}

export function HomeSkeleton({
  nav,
}: {
  nav?: ReactNode;
}) {
  return (
    <Shell nav={nav}>
      <PageHeader />

      <div className="mt-6 rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-5">
        <Bone className="h-3 w-24" />
        <Bone className="mt-3 h-9 w-40" />
        <Bone className="mt-3 h-3 w-52" />

        <div className="mt-5 grid grid-cols-2 gap-3">
          <Bone className="h-11 rounded-[14px]" />
          <Bone className="h-11 rounded-[14px]" />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <Bone
            key={index}
            className="h-[72px] rounded-[16px]"
          />
        ))}
      </div>

      <SectionLabel />
      <RowsCard rows={4} />
    </Shell>
  );
}

export function ListSkeleton({
  nav,
}: {
  nav?: ReactNode;
}) {
  return (
    <Shell nav={nav}>
      <PageHeader />

      <div className="mt-5 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <Bone className="h-3 w-20" />
        <Bone className="mt-3 h-7 w-32" />
      </div>

      <Bone className="mt-5 h-12 rounded-[16px]" />

      <SectionLabel />
      <RowsCard rows={6} />
    </Shell>
  );
}

export function DetailSkeleton({
  nav,
}: {
  nav?: ReactNode;
}) {
  return (
    <Shell nav={nav}>
      <Bone className="h-4 w-16" />

      <Bone className="mt-6 h-3 w-24" />
      <Bone className="mt-2.5 h-8 w-56" />

      <div className="mt-6 rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-5">
        <Bone className="h-3 w-20" />
        <Bone className="mt-3 h-9 w-36" />

        <div className="mt-5 space-y-3">
          <Bone className="h-3 w-full" />
          <Bone className="h-3 w-5/6" />
          <Bone className="h-3 w-2/3" />
        </div>
      </div>

      <SectionLabel />
      <RowsCard rows={3} />
    </Shell>
  );
}
