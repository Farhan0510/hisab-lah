"use client";

export default function DeletePaymentMethodButton({
  provider,
}: {
  provider: string;
}) {
  const label =
    provider === "tng"
      ? "Touch 'n Go"
      : provider === "duitnow"
      ? "DuitNow"
      : provider === "maybank"
      ? "Maybank"
      : "this payment method";

  return (
    <button
      type="submit"
      onClick={(event) => {
        const confirmed = window.confirm(
          `Delete ${label} QR?\n\nThis will remove this payment method and its QR image.`
        );

        if (!confirmed) {
          event.preventDefault();
        }
      }}
      className="rounded-full border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-1 text-[10px] font-medium text-[var(--danger)] transition hover:opacity-80"
    >
      Delete
    </button>
  );
}