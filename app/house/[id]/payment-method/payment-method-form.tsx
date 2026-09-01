"use client";

import { useActionState, useState } from "react";
import { savePaymentMethod } from "./actions";

type ExistingMethod = {
  id: string;
  provider: string;
  qr_path: string;
  qrSignedUrl: string | null;
};

const initialState = {
  error: null as string | null,
};

const providerLabels: Record<string, string> = {
  duitnow: "DuitNow",
  maybank: "Maybank",
  tng: "Touch 'n Go",
  other: "Other",
};

export default function PaymentMethodForm({
  houseId,
  memberId,
  existingMethods,
}: {
  houseId: string;
  memberId: string;
  existingMethods: ExistingMethod[];
}) {
  const [provider, setProvider] =
    useState("duitnow");

  const boundAction = savePaymentMethod.bind(
    null,
    houseId,
    memberId
  );

  const [state, formAction, pending] =
    useActionState(
      boundAction,
      initialState
    );

  const existingMethod =
    existingMethods.find(
      (method) =>
        method.provider === provider
    ) ?? null;

  const providerLabel =
    providerLabels[provider] ??
    provider;

  return (
    <form
      action={formAction}
      className="mt-6 space-y-5"
    >
      {/* HEADER */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-sm font-semibold">
          Add or update payment QR
        </p>

        <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
          Keep a separate QR for each payment provider you use.
        </p>
      </section>

      {/* PROVIDER */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-sm font-semibold">
          QR provider
        </label>

        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Choose which payment method this QR belongs to.
        </p>

        <select
          name="provider"
          value={provider}
          onChange={(event) =>
            setProvider(
              event.target.value
            )
          }
          className="mt-4 w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        >
          <option value="duitnow">
            DuitNow
          </option>

          <option value="maybank">
            Maybank
          </option>

          <option value="tng">
            Touch &apos;n Go
          </option>

          <option value="other">
            Other
          </option>
        </select>

        {existingMethod ? (
          <div className="mt-3 rounded-[12px] border border-[var(--accent)]/20 bg-[var(--accent-soft)] px-3 py-2.5">
            <p className="text-xs text-[var(--accent)]">
              {providerLabel} QR already saved
            </p>
          </div>
        ) : (
          <div className="mt-3 rounded-[12px] border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
            <p className="text-xs text-[var(--text-muted)]">
              No {providerLabel} QR saved yet
            </p>
          </div>
        )}
      </section>

      {/* EXISTING QR FOR SELECTED PROVIDER */}

      {existingMethod?.qrSignedUrl && (
        <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">
                Current {providerLabel} QR
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Upload another image below if you want to replace it.
              </p>
            </div>

            <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent)]">
              Active
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-[16px] border border-[var(--border)] bg-white p-4">
            <img
              src={
                existingMethod.qrSignedUrl
              }
              alt={`${providerLabel} payment QR`}
              className="mx-auto max-h-80 w-full object-contain"
            />
          </div>
        </section>
      )}

      {/* QR UPLOAD */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-sm font-semibold">
          {existingMethod
            ? `Replace ${providerLabel} QR`
            : `Upload ${providerLabel} QR`}
        </label>

        <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
          Upload a screenshot or saved image of your payment QR.
        </p>

        <div className="mt-4 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] p-4">
          <input
            key={provider}
            name="qr"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:rounded-[12px] file:border-0 file:bg-[var(--surface-raised)] file:px-4 file:py-2.5 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--surface-hover)]"
          />
        </div>

        {existingMethod && (
          <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
            Leave this empty if you want to keep the current {providerLabel} QR.
          </p>
        )}
      </section>

      {/* ERROR */}

      {state?.error && (
        <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
          <p className="text-xs text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {/* SAVE */}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
      >
        {pending
          ? "Saving..."
          : existingMethod
          ? `Save ${providerLabel}`
          : `Add ${providerLabel} QR`}
      </button>
    </form>
  );
}