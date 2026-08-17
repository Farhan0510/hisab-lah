import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-between px-6 py-10">
        
        <div>
          <div className="mb-16 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500 text-xl font-bold text-slate-950">
              H
            </div>

            <div>
              <h1 className="text-xl font-semibold">HouseSplit</h1>
              <p className="text-sm text-slate-400">
                Shared expenses made simple
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <h2 className="text-4xl font-bold leading-tight">
              Stop wondering
              <br />
              who owes who.
            </h2>

            <p className="max-w-sm text-lg leading-7 text-slate-400">
              Track rent, utilities, food and shared purchases with your
              roommates in one place.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3">
            <Feature emoji="🏠" title="House bills" />
            <Feature emoji="🍔" title="Food & outings" />
            <Feature emoji="📷" title="Receipts" />
            <Feature emoji="💸" title="Balances" />
          </div>
        </div>

        <div className="space-y-3 pt-10">
          <Link
            href="/signup"
            className="block w-full rounded-2xl bg-emerald-500 px-5 py-4 text-center font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Get started
          </Link>

          <Link
            href="/login"
            className="block w-full rounded-2xl border border-slate-700 px-5 py-4 text-center font-semibold text-white transition hover:bg-slate-900"
          >
            I already have an account
          </Link>
        </div>
      </div>
    </main>
  );
}

function Feature({
  emoji,
  title,
}: {
  emoji: string;
  title: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="mb-2 text-2xl">{emoji}</div>
      <p className="font-medium">{title}</p>
    </div>
  );
}