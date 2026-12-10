import { Bone } from "@/app/house/[id]/loading-skeletons";

export default function Loading() {
  return (
    <main
      aria-busy="true"
      className="min-h-screen bg-[var(--background)] px-5 py-8 text-[var(--text-primary)]"
    >
      <span className="sr-only">
        Loading…
      </span>

      <div className="mx-auto max-w-md pb-12">
        {/* BRAND */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent)]">
              H
            </div>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Hisab Lah
            </p>
          </div>

          <Bone className="h-3 w-14" />
        </div>

        {/* USER */}
        <div className="mt-8 flex items-center gap-3">
          <Bone className="h-11 w-11 shrink-0 rounded-full" />

          <div className="min-w-0 flex-1">
            <Bone className="h-3 w-16" />
            <Bone className="mt-2 h-7 w-44" />
          </div>
        </div>

        {/* HOUSES */}
        <div className="mt-8">
          <Bone className="h-3 w-20" />
          <Bone className="mt-2 h-5 w-24" />

          <div className="mt-4 space-y-3">
            {Array.from({ length: 2 }, (_, index) => (
              <div
                key={index}
                className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <Bone className="h-4 w-36" />
                <Bone className="mt-2 h-3 w-24" />
                <Bone className="mt-4 h-6 w-28" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
