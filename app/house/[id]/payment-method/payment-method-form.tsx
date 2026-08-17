"use client";

import { useActionState } from "react";
import { savePaymentMethod } from "./actions";

type ExistingMethod =
  | {
      id: string;
      provider: string;
      qr_path: string;
    }
  | null;

const initialState = {
  error: null as string | null,
};

export default function PaymentMethodForm({
  houseId,
  memberId,
  existingMethod,
  qrSignedUrl,
}: {
  houseId: string;
  memberId: string;
  existingMethod: ExistingMethod;
  qrSignedUrl: string | null;
}) {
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

  return (
    <form
      action={formAction}
      className="mt-6 space-y-5"
    >
      {/* CURRENT QR */}

      {qrSignedUrl && (
        <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">
                Current QR
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                This is what roommates will see when paying you.
              </p>
            </div>

            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent)]">
              Active
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-[16px] border border-[var(--border)] bg-white p-4">
            <img
              src={qrSignedUrl}
              alt="Current payment QR"
              className="mx-auto max-h-80 w-full object-contain"
            />
          </div>
        </section>
      )}

      {/* PROVIDER */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-sm font-semibold">
          QR provider
        </label>

        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Choose the service this QR belongs to.
        </p>

        <select
          name="provider"
          defaultValue={
            existingMethod?.provider || "duitnow"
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
      </section>

      {/* QR UPLOAD */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-sm font-semibold">
          {existingMethod
            ? "Replace QR image"
            : "Upload QR image"}
        </label>

        <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
          Upload a screenshot or saved image of your payment QR.
        </p>

        <div className="mt-4 rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] p-4">
          <input
            name="qr"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:rounded-[12px] file:border-0 file:bg-[var(--surface-raised)] file:px-4 file:py-2.5 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--surface-hover)]"
          />
        </div>

        {existingMethod && (
          <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
            Leave this empty if you only want to change the provider.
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
          ? "Save changes"
          : "Save payment QR"}
      </button>
    </form>
  );
}