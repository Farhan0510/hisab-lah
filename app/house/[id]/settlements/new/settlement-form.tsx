"use client";

import Link from "next/link";

import {
  useActionState,
  useMemo,
  useState,
} from "react";

import { createSettlement } from "./actions";

type Member = {
  id: string;
  display_name: string;
};

const initialState = {
  error: null as string | null,
};

export default function SettlementForm({
  houseId,
  members,
  defaultFromMember,
  defaultToMember,
  defaultAmount,
  debtLimits,
}: {
  houseId: string;
  members: Member[];
  defaultFromMember?: string;
  defaultToMember?: string;
  defaultAmount?: string;
  debtLimits: Record<string, number>;
}) {
  const boundAction =
    createSettlement.bind(
      null,
      houseId
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundAction,
    initialState
  );


  const [
  proofInfo,
  setProofInfo,
] = useState<
  string | null
>(null);

const [
  compressingProof,
  setCompressingProof,
] = useState(false);

  // =========================================
  // SELECTED MEMBERS
  // =========================================

  const initialFromMember =
    defaultFromMember ||
    members[0]?.id ||
    "";

  const initialToMember =
    defaultToMember ||
    members[1]?.id ||
    members[0]?.id ||
    "";

  const [
    fromMember,
    setFromMember,
  ] = useState(
    initialFromMember
  );

  const [
    toMember,
    setToMember,
  ] = useState(
    initialToMember
  );

  // =========================================
  // CURRENT DEBT
  // =========================================

  const currentDebt =
    debtLimits[
      `${fromMember}:${toMember}`
    ] ?? 0;

  // =========================================
  // PAYMENT AMOUNT
  // =========================================

  const [
    paymentAmount,
    setPaymentAmount,
  ] = useState(
    defaultAmount || ""
  );

  // =========================================
  // SMART QUICK-PAY AMOUNTS
  // =========================================

  const quickAmounts =
    useMemo(() => {
      const fullAmount =
        currentDebt;

      if (
        !Number.isFinite(
          fullAmount
        ) ||
        fullAmount <= 0
      ) {
        return [];
      }

      const values =
        new Set<number>();

      values.add(
        fullAmount
      );

      if (
        fullAmount >= 400
      ) {
        values.add(
          Math.floor(
            fullAmount /
              100
          ) * 100
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.75) /
              50
          ) * 50
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.5) /
              50
          ) * 50
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.25) /
              50
          ) * 50
        );
      } else if (
        fullAmount >= 100
      ) {
        values.add(
          Math.floor(
            (fullAmount *
              0.9) /
              5
          ) * 5
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.75) /
              5
          ) * 5
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.5) /
              5
          ) * 5
        );

        values.add(
          Math.floor(
            (fullAmount *
              0.25) /
              5
          ) * 5
        );
      } else {
        values.add(
          Math.floor(
            fullAmount *
              0.75
          )
        );

        values.add(
          Math.floor(
            fullAmount *
              0.5
          )
        );

        values.add(
          Math.floor(
            fullAmount *
              0.25
          )
        );
      }

      return Array.from(
        values
      )
        .filter(
          (value) =>
            value > 0 &&
            value <=
              fullAmount
        )
        .sort(
          (a, b) =>
            b - a
        )
        .slice(0, 5);
    }, [currentDebt]);

  // =========================================
  // MEMBER CHANGE HANDLERS
  // =========================================

  function handleFromChange(
    value: string
  ) {
    setFromMember(
      value
    );

    const newDebt =
      debtLimits[
        `${value}:${toMember}`
      ] ?? 0;

    setPaymentAmount(
      newDebt > 0
        ? newDebt.toFixed(
            2
          )
        : ""
    );
  }

  function handleToChange(
    value: string
  ) {
    setToMember(
      value
    );

    const newDebt =
      debtLimits[
        `${fromMember}:${value}`
      ] ?? 0;

    setPaymentAmount(
      newDebt > 0
        ? newDebt.toFixed(
            2
          )
        : ""
    );
  }

  // =========================================
  // PAYMENT VALIDATION
  // =========================================

  const numericPaymentAmount =
    Number(
      paymentAmount
    );

  const amountTooHigh =
    currentDebt > 0 &&
    Number.isFinite(
      numericPaymentAmount
    ) &&
    numericPaymentAmount >
      currentDebt + 0.001;

  const noDebt =
    fromMember ===
      toMember ||
    currentDebt <= 0;

  const fromName =
    members.find(
      (member) =>
        member.id ===
        fromMember
    )?.display_name ||
    "Roommate";

  const toName =
    members.find(
      (member) =>
        member.id ===
        toMember
    )?.display_name ||
    "Roommate";



    async function compressPaymentProof(
  file: File
): Promise<File> {
  const supportedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (
    !supportedTypes.includes(
      file.type
    )
  ) {
    return file;
  }

  const imageUrl =
    URL.createObjectURL(file);

  try {
    const image =
      new Image();

    await new Promise<void>(
      (
        resolve,
        reject
      ) => {
        image.onload = () =>
          resolve();

        image.onerror =
          () =>
            reject(
              new Error(
                "Could not read image"
              )
            );

        image.src =
          imageUrl;
      }
    );

    const maxDimension =
      1600;

    let width =
      image.width;

    let height =
      image.height;

    if (
      width >
        maxDimension ||
      height >
        maxDimension
    ) {
      const scale =
        Math.min(
          maxDimension /
            width,
          maxDimension /
            height
        );

      width = Math.round(
        width * scale
      );

      height = Math.round(
        height * scale
      );
    }

    const canvas =
      document.createElement(
        "canvas"
      );

    canvas.width =
      width;

    canvas.height =
      height;

    const context =
      canvas.getContext(
        "2d"
      );

    if (!context) {
      return file;
    }

    context.fillStyle =
      "#ffffff";

    context.fillRect(
      0,
      0,
      width,
      height
    );

    context.drawImage(
      image,
      0,
      0,
      width,
      height
    );

    const blob =
      await new Promise<
        Blob | null
      >((resolve) => {
        canvas.toBlob(
          resolve,
          "image/jpeg",
          0.82
        );
      });

    if (!blob) {
      return file;
    }

    if (
      blob.size >=
      file.size
    ) {
      return file;
    }

    const baseName =
      file.name.replace(
        /\.[^.]+$/,
        ""
      ) || "payment-proof";

    return new File(
      [blob],
      `${baseName}.jpg`,
      {
        type:
          "image/jpeg",
        lastModified:
          Date.now(),
      }
    );
  } finally {
    URL.revokeObjectURL(
      imageUrl
    );
  }
}

async function handleProofChange(
  event: React.ChangeEvent<HTMLInputElement>
) {
  const input =
    event.currentTarget;

  const file =
    input.files?.[0];

  if (!file) {
    setProofInfo(null);
    return;
  }

  if (
    file.size >
    25 * 1024 * 1024
  ) {
    setProofInfo(
      "This image is over 25 MB."
    );

    input.value = "";
    return;
  }

  setCompressingProof(
    true
  );

  setProofInfo(
    "Preparing payment proof..."
  );

  try {
    const compressedFile =
      await compressPaymentProof(
        file
      );

    if (
      compressedFile.size >
      10 * 1024 * 1024
    ) {
      setProofInfo(
        "Payment proof is still over 10 MB."
      );

      input.value = "";
      return;
    }

    const dataTransfer =
      new DataTransfer();

    dataTransfer.items.add(
      compressedFile
    );

    input.files =
      dataTransfer.files;

    const finalMB = (
      compressedFile.size /
      1024 /
      1024
    ).toFixed(2);

    setProofInfo(
      `${compressedFile.name} • ${finalMB} MB`
    );
  } catch {
    setProofInfo(
      `${file.name} • Using original image`
    );
  } finally {
    setCompressingProof(
      false
    );
  }
}

  // =========================================
  // PAGE
  // =========================================

  return (
    <form
      action={formAction}
      className="mt-7 space-y-5"
    >
      {/* ERROR */}

      {state.error && (
        <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {/* WHO */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Payment direction
        </p>

        <div className="space-y-4">
          {/* FROM */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Who paid?
            </label>

            <select
              name="fromMember"
              required
              value={
                fromMember
              }
              onChange={(
                event
              ) =>
                handleFromChange(
                  event.target
                    .value
                )
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            >
              {members.map(
                (member) => (
                  <option
                    key={
                      member.id
                    }
                    value={
                      member.id
                    }
                  >
                    {
                      member.display_name
                    }
                  </option>
                )
              )}
            </select>
          </div>

          {/* TO */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Who received?
            </label>

            <select
              name="toMember"
              required
              value={toMember}
              onChange={(
                event
              ) =>
                handleToChange(
                  event.target
                    .value
                )
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            >
              {members.map(
                (member) => (
                  <option
                    key={
                      member.id
                    }
                    value={
                      member.id
                    }
                  >
                    {
                      member.display_name
                    }
                  </option>
                )
              )}
            </select>
          </div>
        </div>
      </section>

      {/* CURRENT DEBT */}

      {noDebt ? (
        <div className="rounded-[16px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-4 py-4">
          <p className="text-sm font-semibold text-[var(--warning)]">
            No payment needed
          </p>

          <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
            {fromName} does not currently owe {toName} anything in this direction.
          </p>
        </div>
      ) : (
        <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">
            Current amount owed
          </p>

          <p
            className="mt-1 text-[26px] font-semibold tracking-[-0.035em]"
            style={{
              fontVariantNumeric:
                "tabular-nums",
            }}
          >
            RM{" "}
            {currentDebt.toFixed(
              2
            )}
          </p>

          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {fromName} → {toName}
          </p>
        </section>
      )}

      {/* AMOUNT */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-xs font-medium text-[var(--text-muted)]">
          Payment amount
        </label>

        {quickAmounts.length >
          0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {quickAmounts.map(
              (amount) => {
                const formatted =
                  amount.toFixed(
                    2
                  );

                const selected =
                  Number(
                    paymentAmount
                  ) === amount;

                return (
                  <button
                    key={amount}
                    type="button"
                    onClick={() =>
                      setPaymentAmount(
                        formatted
                      )
                    }
                    className={`rounded-full border px-3 py-2 text-xs font-medium transition ${
                      selected
                        ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    RM{" "}
                    {amount.toFixed(
                      2
                    )}
                  </button>
                );
              }
            )}
          </div>
        )}

        <div
          className={`mt-3 flex overflow-hidden rounded-[14px] border bg-[var(--background)] transition ${
            amountTooHigh
              ? "border-[var(--danger)]"
              : "border-[var(--border)] focus-within:border-[var(--accent)]"
          }`}
        >
          <span className="flex items-center border-r border-[var(--border)] px-4 text-sm text-[var(--text-muted)]">
            RM
          </span>

          <input
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            max={
              currentDebt > 0
                ? currentDebt.toFixed(
                    2
                  )
                : undefined
            }
            required
            disabled={
              noDebt
            }
            value={
              paymentAmount
            }
            onChange={(
              event
            ) =>
              setPaymentAmount(
                event.target
                  .value
              )
            }
            placeholder="0.00"
            className="w-full bg-transparent px-4 py-3 text-sm text-[var(--text-primary)] outline-none disabled:cursor-not-allowed disabled:opacity-40"
          />
        </div>

        {amountTooHigh && (
          <p className="mt-2 text-xs text-[var(--danger)]">
            Maximum payment is RM{" "}
            {currentDebt.toFixed(
              2
            )}
            .
          </p>
        )}

        {!noDebt &&
          !amountTooHigh && (
            <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
              Pay the full amount or enter a smaller amount for a partial payment.
            </p>
          )}
      </section>

      {/* DATE + NOTES */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Payment details
        </p>

        <div className="space-y-4">
          {/* DATE */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Date
            </label>

            <input
              name="settlementDate"
              type="date"
              required
              defaultValue={
                new Date()
                  .toISOString()
                  .split("T")[0]
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>

          {/* NOTES */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Notes
            </label>

            <textarea
              name="notes"
              rows={3}
              maxLength={500}
              placeholder="Optional"
              className="w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </section>


      {/* PAYMENT PROOF */}

<section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
  <p className="text-xs font-medium text-[var(--text-muted)]">
    Payment proof
  </p>

  <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
    Optional screenshot of DuitNow, TNG or bank transfer.
  </p>

  <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] px-4 py-6 text-center transition hover:border-[var(--accent)]">
    <span className="text-xl">
      🧾
    </span>

    <span className="mt-2 text-sm font-medium">
      Add payment proof
    </span>

    <span className="mt-1 text-xs text-[var(--text-muted)]">
      Choose screenshot or photo
    </span>

    <input
      name="paymentProof"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
      onChange={
        handleProofChange
      }
      disabled={
        compressingProof
      }
      className="hidden"
    />
  </label>

  {proofInfo && (
    <p
      className={`mt-3 text-xs ${
        proofInfo.includes(
          "over"
        )
          ? "text-[var(--danger)]"
          : "text-[var(--text-muted)]"
      }`}
    >
      {proofInfo}
    </p>
  )}
</section>

      {/* SUBMIT */}

      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/house/${houseId}/balances`}
          className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={
            pending ||
            noDebt ||
            amountTooHigh ||
            !paymentAmount ||
            compressingProof ||
            numericPaymentAmount <=
              0
          }
          className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {compressingProof
  ? "Preparing proof..."
  : pending
  ? "Recording..."
  : "Record payment"}
        </button>
      </div>
    </form>
  );
}