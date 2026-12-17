"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { ConfirmDialog } from "@/components/confirm-dialog";

// Rendered inside the <form action={deletePaymentMethod...}>.
// The button opens the dialog; confirming submits that form.
// useFormStatus keeps the button disabled while the action runs.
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

  const { pending } = useFormStatus();
  const [open, setOpen] = useState(false);
  const buttonRef =
    useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={pending}
        onClick={() => setOpen(true)}
        className="rounded-full border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-1 text-[10px] font-medium text-[var(--danger)] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Deleting..." : "Delete"}
      </button>

      <ConfirmDialog
        open={open}
        variant="danger"
        title={`Delete ${label} QR?`}
        description="This will remove this payment method and its QR image."
        confirmLabel="Delete"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          buttonRef.current?.form?.requestSubmit();
        }}
      />
    </>
  );
}
