"use client";

import Link from "next/link";
import {
  useActionState,
  useMemo,
  useState,
} from "react";

import { updateExpense } from "./actions";

type Member = {
  id: string;
  display_name: string;
};

type CustomCategory = {
  id: string;
  name: string;
  emoji: string;
};

type Split = {
  member_id: string;
  amount_owed: number | string;
};

type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number | string;
  paid_by: string;
  expense_date: string;
  notes: string | null;
  receipt_url: string | null;
};

const initialState = {
  error: null as string | null,
};

export default function EditExpenseForm({
  houseId,
  expense,
  members,
  splits,
  customCategories,
  receiptSignedUrl,
}: {
  houseId: string;
  expense: Expense;
  members: Member[];
  splits: Split[];
  customCategories: CustomCategory[];
  receiptSignedUrl: string | null;
}) {
  const initialSelected =
    splits.map(
      (split) => split.member_id
    );

  const initialSplitValues =
    Object.fromEntries(
      splits.map((split) => [
        split.member_id,
        Number(
          split.amount_owed
        ).toFixed(2),
      ])
    );

  const [
    selectedMembers,
    setSelectedMembers,
  ] = useState<string[]>(
    initialSelected
  );

  const [amount, setAmount] =
    useState(
      Number(
        expense.amount
      ).toFixed(2)
    );

  const [
    receiptInfo,
    setReceiptInfo,
  ] = useState<string | null>(
    null
  );

  const [
    compressingReceipt,
    setCompressingReceipt,
  ] = useState(false);

  const [
    splitValues,
    setSplitValues,
  ] = useState<
    Record<string, string>
  >(initialSplitValues);

  const boundAction =
    updateExpense.bind(
      null,
      houseId,
      expense.id
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundAction,
    initialState
  );


  async function compressReceipt(
    file: File
  ): Promise<File> {
    const supportedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    // Leave HEIC/HEIF and unknown formats untouched.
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

      canvas.width = width;
      canvas.height = height;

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
        blob.size >= file.size
      ) {
        return file;
      }

      const baseName =
        file.name.replace(
          /\.[^.]+$/,
          ""
        ) || "receipt";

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

  async function handleReceiptChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const input =
      event.currentTarget;

    const file =
      input.files?.[0];

    if (!file) {
      setReceiptInfo(null);
      return;
    }

    const maxOriginalBytes =
      25 *
      1024 *
      1024;

    const maxUploadBytes =
      10 *
      1024 *
      1024;

    if (
      file.size >
      maxOriginalBytes
    ) {
      setReceiptInfo(
        "This image is over 25 MB. Choose a smaller photo."
      );

      input.value = "";
      return;
    }

    setCompressingReceipt(
      true
    );

    setReceiptInfo(
      "Preparing receipt..."
    );

    try {
      const compressedFile =
        await compressReceipt(
          file
        );

      if (
        compressedFile.size >
        maxUploadBytes
      ) {
        setReceiptInfo(
          "Receipt is still over 10 MB after compression. Choose a smaller image."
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

      const originalMB = (
        file.size /
        1024 /
        1024
      ).toFixed(2);

      const finalMB = (
        compressedFile.size /
        1024 /
        1024
      ).toFixed(2);

      if (
        compressedFile.size <
        file.size
      ) {
        setReceiptInfo(
          `${compressedFile.name} • ${originalMB} MB → ${finalMB} MB`
        );
      } else {
        setReceiptInfo(
          `${file.name} • ${originalMB} MB`
        );
      }
    } catch {
      setReceiptInfo(
        `${file.name} • Using original image`
      );
    } finally {
      setCompressingReceipt(
        false
      );
    }
  }

  function toggleMember(
    memberId: string
  ) {
    setSelectedMembers(
      (current) => {
        if (
          current.includes(
            memberId
          )
        ) {
          return current.filter(
            (id) =>
              id !== memberId
          );
        }

        return [
          ...current,
          memberId,
        ];
      }
    );
  }

  function updateSplit(
    memberId: string,
    value: string
  ) {
    setSplitValues(
      (current) => ({
        ...current,
        [memberId]: value,
      })
    );
  }

  const selectedMemberObjects =
    useMemo(
      () =>
        members.filter(
          (member) =>
            selectedMembers.includes(
              member.id
            )
        ),
      [
        members,
        selectedMembers,
      ]
    );

  const assignedTotal =
    selectedMemberObjects.reduce(
      (
        sum,
        member
      ) =>
        sum +
        (Number(
          splitValues[
          member.id
          ]
        ) || 0),
      0
    );

  const target =
    Number(amount) || 0;

  const splitValid =
    Math.abs(
      assignedTotal -
      target
    ) < 0.001;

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

      {/* DETAILS */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Expense details
        </p>

        <div className="space-y-4">
          {/* TITLE */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              What was it for?
            </label>

            <input
              name="title"
              defaultValue={
                expense.title
              }
              required
              maxLength={100}
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>

          {/* AMOUNT */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Amount
            </label>

            <div className="flex overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--background)] transition focus-within:border-[var(--accent)]">
              <span className="flex items-center border-r border-[var(--border)] px-4 text-sm text-[var(--text-muted)]">
                RM
              </span>

              <input
                name="amount"
                value={amount}
                onChange={(e) =>
                  setAmount(
                    e.target.value
                  )
                }
                type="number"
                step="0.01"
                min="0.01"
                required
                className="w-full bg-transparent px-4 py-3 text-sm text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          {/* CATEGORY */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Category
            </label>

            <select
              name="category"
              defaultValue={
                expense.category
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            >
              <option value="rent">
                🏠 Rent
              </option>

              <option value="electricity">
                ⚡ Electricity
              </option>

              <option value="water">
                💧 Water
              </option>

              <option value="wifi">
                📶 Wi-Fi
              </option>

              <option value="food">
                🍔 Food
              </option>

              <option value="groceries">
                🛒 Groceries
              </option>

              <option value="transport">
                🚗 Transport
              </option>

              <option value="household">
                🧹 Household
              </option>

              <option value="other">
                📦 Other
              </option>
              {customCategories.length > 0 && (
  <optgroup label="Custom categories">
    {customCategories.map(
      (customCategory) => (
        <option
          key={customCategory.id}
          value={customCategory.name
            .trim()
            .toLowerCase()}
        >
          {customCategory.emoji}{" "}
          {customCategory.name}
        </option>
      )
    )}
  </optgroup>
)}
            </select>
          </div>

          {/* DATE */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Date
            </label>

            <input
              name="expenseDate"
              type="date"
              required
              defaultValue={
                expense.expense_date
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </section>

      {/* PAYER */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          Who paid?
        </label>

        <select
          name="paidBy"
          defaultValue={
            expense.paid_by
          }
          required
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
      </section>

      {/* PARTICIPANTS */}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Who was involved?
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Existing expenses are edited using exact RM amounts.
            </p>
          </div>

          <span className="shrink-0 text-xs text-[var(--text-muted)]">
            {
              selectedMembers.length
            }{" "}
            selected
          </span>
        </div>

        <div className="overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
          {members.map(
            (
              member,
              index
            ) => {
              const selected =
                selectedMembers.includes(
                  member.id
                );

              const initials =
                String(
                  member.display_name
                )
                  .split(/\s+/)
                  .filter(Boolean)
                  .map(
                    (
                      part: string
                    ) =>
                      part[0]
                  )
                  .join("")
                  .slice(
                    0,
                    2
                  )
                  .toUpperCase();

              return (
                <label
                  key={
                    member.id
                  }
                  className={`flex cursor-pointer items-center gap-3 px-4 py-4 transition ${index > 0
                    ? "border-t border-[var(--border)]"
                    : ""
                    } ${selected
                      ? "bg-[var(--accent-soft)]"
                      : ""
                    }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${selected
                      ? "border-[var(--accent)]/40 text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)]"
                      }`}
                  >
                    {
                      initials
                    }
                  </div>

                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {
                      member.display_name
                    }
                  </span>

                  <input
                    type="checkbox"
                    name="participants"
                    value={
                      member.id
                    }
                    checked={
                      selected
                    }
                    onChange={() =>
                      toggleMember(
                        member.id
                      )
                    }
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                </label>
              );
            }
          )}
        </div>
      </section>

      {/* SPLIT AMOUNTS */}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Split amounts
          </p>

          <span className="text-xs text-[var(--text-muted)]">
            Exact RM
          </span>
        </div>

        <div className="space-y-2">
          {selectedMemberObjects.map(
            (member) => (
              <div
                key={
                  member.id
                }
                className="flex items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {
                    member.display_name
                  }
                </span>

                <span className="text-xs text-[var(--text-muted)]">
                  RM
                </span>

                <input
                  name={`split_${member.id}`}
                  type="number"
                  step="0.01"
                  min="0"
                  value={
                    splitValues[
                    member.id
                    ] || ""
                  }
                  onChange={(e) =>
                    updateSplit(
                      member.id,
                      e.target.value
                    )
                  }
                  className="w-20 rounded-[11px] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-right text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
                />
              </div>
            )
          )}
        </div>

        {/* SPLIT SUMMARY */}

        <div
          className={`mt-2 rounded-[14px] border px-4 py-3 ${splitValid
            ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
            : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
            }`}
        >
          <div className="flex items-center justify-between gap-4">
            <span
              className={`text-xs ${splitValid
                ? "text-[var(--accent)]"
                : "text-[var(--warning)]"
                }`}
            >
              Assigned
            </span>

            <span
              className={`text-sm font-semibold ${splitValid
                ? "text-[var(--accent)]"
                : "text-[var(--warning)]"
                }`}
            >
              RM{" "}
              {assignedTotal.toFixed(
                2
              )}
            </span>
          </div>

          {!splitValid &&
            target > 0 && (
              <p className="mt-2 text-xs text-[var(--warning)]">
                Must equal RM{" "}
                {target.toFixed(
                  2
                )}
              </p>
            )}
        </div>
      </section>

      {/* RECEIPT */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-xs font-medium text-[var(--text-muted)]">
          Receipt
        </p>

        {expense.receipt_url &&
          receiptSignedUrl ? (
          <div className="mt-3 space-y-3">

            {/* CURRENT */}

            <a
              href={
                receiptSignedUrl
              }
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-3"
            >
              <div className="overflow-hidden rounded-[12px] bg-white">
                <img
                  src={
                    receiptSignedUrl
                  }
                  alt="Current expense receipt"
                  className="max-h-64 w-full object-contain"
                />
              </div>

              <p className="mt-3 text-center text-xs font-medium text-[var(--accent)]">
                Open current receipt
              </p>
            </a>

            {/* REPLACE */}

            <div>
              <p className="mb-2 text-xs text-[var(--text-muted)]">
                Replace receipt
              </p>

              <div className="rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] p-4">
                <input
                  name="receipt"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  onChange={
                    handleReceiptChange
                  }
                  disabled={
                    compressingReceipt
                  }
                  className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:rounded-[11px] file:border-0 file:bg-[var(--surface-raised)] file:px-3 file:py-2.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
                />
              </div>
            </div>

            {/* REMOVE */}

            <label className="flex cursor-pointer items-center gap-3 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
              <input
                type="checkbox"
                name="removeReceipt"
                value="yes"
                className="h-4 w-4 accent-[var(--danger)]"
              />

              <span className="text-xs font-medium text-[var(--danger)]">
                Remove current receipt
              </span>
            </label>
          </div>
        ) : (
          <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] px-4 py-6 text-center transition hover:border-[var(--accent)]">
            <span className="text-xl">
              📷
            </span>

            <span className="mt-2 text-sm font-medium">
              Add receipt
            </span>

            <span className="mt-1 text-xs text-[var(--text-muted)]">
              Take a photo or choose from gallery
            </span>

            <input
              name="receipt"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              onChange={
                handleReceiptChange
              }
              disabled={
                compressingReceipt
              }
              className="hidden"
            />
          </label>
        )}

        {receiptInfo && (
          <p
            className={`mt-3 text-xs leading-5 ${receiptInfo.includes(
              "over"
            )
                ? "text-[var(--danger)]"
                : "text-[var(--text-muted)]"
              }`}
          >
            {receiptInfo}
          </p>
        )}
      </section>

      {/* NOTES */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-xs font-medium text-[var(--text-muted)]">
          Notes
        </label>

        <textarea
          name="notes"
          rows={3}
          maxLength={500}
          defaultValue={
            expense.notes || ""
          }
          placeholder="Optional"
          className="mt-2 w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </section>

      {/* ACTIONS */}

      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/house/${houseId}/expenses/${expense.id}`}
          className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={
            pending ||
            compressingReceipt ||
            selectedMembers.length ===
            0 ||
            !splitValid
          }
          className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {compressingReceipt
            ? "Preparing..."
            : pending
              ? "Saving..."
              : "Save changes"}
        </button>
      </div>
    </form>
  );
}