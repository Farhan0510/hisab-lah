/*
 * Small currency tag shown next to an amount only when the
 * expense's original currency differs from the house currency, so
 * normal single-currency houses look exactly as before.
 */
export function isForeignCurrency(
  originalCurrency: string | null | undefined,
  baseCurrency: string
) {
  return (
    !!originalCurrency &&
    originalCurrency !== baseCurrency
  );
}

export default function CurrencyBadge({
  code,
}: {
  code: string;
}) {
  return (
    <span className="ml-1.5 inline-block rounded-full bg-[var(--surface-raised)] px-1.5 py-0.5 align-middle text-[9px] font-semibold tracking-[0.04em] text-[var(--text-muted)]">
      {code}
    </span>
  );
}
