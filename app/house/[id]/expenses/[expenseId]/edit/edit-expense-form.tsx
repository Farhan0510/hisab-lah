"use client";

import Link from "next/link";
import {
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import CurrencyRateField from "../../../currency-rate-field";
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
  amount_owed:
    | number
    | string;
};

type Expense = {
  id: string;
  title: string;
  category: string;
  balance_group:
  | "big_bill"
  | "daily";
  amount:
    | number
    | string;
  paid_by: string;
  expense_date: string;
  notes: string | null;
  receipt_url: string | null;
  is_itemized: boolean;
  itemized_adjustment:
  | number
  | string;
};

type InitialItem = {
  id: string;
  name: string;
  quantity:
    | number
    | string;
  total_amount:
    | number
    | string;
  sort_order: number;
  memberIds: string[];
};

type EditableItem = {
  key: string;
  name: string;
  quantity: string;
  totalAmount: string;
  memberIds: string[];
};

const initialState = {
  error: null as string | null,
};

function initials(
  name: string
) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (part) =>
        part[0]
    )
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function EditExpenseForm({
  currency: baseCurrency,
  initialCurrency,
  initialFxRate,
  houseId,
  expense,
  members,
  splits,
  initialItems,
  customCategories,
  receiptSignedUrl,
}: {
  currency: string;
  initialCurrency: string;
  initialFxRate: string;
  houseId: string;
  expense: Expense;
  members: Member[];
  splits: Split[];
  initialItems: InitialItem[];
  customCategories:
    CustomCategory[];
  receiptSignedUrl:
    string | null;
}) {
  const [currency, setCurrency] =
    useState(initialCurrency);

  const [fxRate, setFxRate] =
    useState(
      initialCurrency ===
        baseCurrency
        ? ""
        : initialFxRate
    );

  const isItemized =
    Boolean(
      expense.is_itemized
    );

    const [
  itemizedAdjustment,
  setItemizedAdjustment,
] = useState(
  Number(
    expense.itemized_adjustment
  ) || 0
);

  const initialSelected =
    splits.map(
      (split) =>
        split.member_id
    );

  const initialSplitValues =
    Object.fromEntries(
      splits.map(
        (split) => [
          split.member_id,
          Number(
            split.amount_owed
          ).toFixed(2),
        ]
      )
    );

  const [
    selectedMembers,
    setSelectedMembers,
  ] = useState<string[]>(
    initialSelected
  );

  const [paidBy, setPaidBy] =
    useState(
      expense.paid_by
    );

    const [
  balanceGroup,
  setBalanceGroup,
] = useState<
  "big_bill" | "daily"
>(
  expense.balance_group ===
    "big_bill"
    ? "big_bill"
    : "daily"
);

  const [amount, setAmount] =
    useState(
      Number(
        expense.amount
      ).toFixed(2)
    );

  const [items, setItems] =
    useState<EditableItem[]>(
      initialItems.map(
        (item) => ({
          key:
            item.id,
          name:
            item.name,
          quantity:
            String(
              Number(
                item.quantity
              )
            ),
          totalAmount:
  (
    Number(
      item.total_amount
    ) /
    Math.max(
      Number(
        item.quantity
      ) || 1,
      0.01
    )
  ).toFixed(2),
          memberIds:
            item.memberIds,
        })
      )
    );

  const [
    receiptInfo,
    setReceiptInfo,
  ] = useState<
    string | null
  >(null);

  const [
    compressingReceipt,
    setCompressingReceipt,
  ] = useState(false);

  const [
    splitValues,
    setSplitValues,
  ] = useState<
    Record<string, string>
  >(
    initialSplitValues
  );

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

  const itemTotal =
  items.reduce(
    (
      sum,
      item
    ) => {
      const quantity =
        Number(
          item.quantity
        ) || 0;

      const unitPrice =
        Number(
          item.totalAmount
        ) || 0;

      return (
        sum +
        quantity *
          unitPrice
      );
    },
    0
  );

const itemizedExpenseTotal =
  Math.round(
    (
      itemTotal +
      itemizedAdjustment
    ) *
      100
  ) / 100;

  const itemizedPayload =
  JSON.stringify(
    items.map(
      (item) => {
        const quantity =
          Number(
            item.quantity
          );

        const unitPrice =
          Number(
            item.totalAmount
          );

        const lineTotal =
          Math.round(
            quantity *
              unitPrice *
              100
          ) / 100;

        return {
          name:
            item.name.trim(),

          quantity,

          totalAmount:
            lineTotal,

          memberIds:
            item.memberIds,
        };
      }
    )
  );

  const itemizedValid =
    items.length > 0 &&
    items.every(
      (item) =>
        item.name.trim()
          .length > 0 &&
        Number.isFinite(
          Number(
            item.quantity
          )
        ) &&
        Number(
          item.quantity
        ) > 0 &&
        Number.isFinite(
          Number(
            item.totalAmount
          )
        ) &&
        Number(
          item.totalAmount
        ) >= 0 &&
        item.memberIds
          .length > 0
    ) &&
    itemTotal > 0;

  async function compressReceipt(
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
      URL.createObjectURL(
        file
      );

    try {
      const image =
        new Image();

      await new Promise<void>(
        (
          resolve,
          reject
        ) => {
          image.onload =
            () => resolve();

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

        width =
          Math.round(
            width *
              scale
          );

        height =
          Math.round(
            height *
              scale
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
        >(
          (resolve) => {
            canvas.toBlob(
              resolve,
              "image/jpeg",
              0.82
            );
          }
        );

      if (
        !blob ||
        blob.size >=
          file.size
      ) {
        return file;
      }

      const baseName =
        file.name.replace(
          /\.[^.]+$/,
          ""
        ) ||
        "receipt";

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
    event:
      React.ChangeEvent<HTMLInputElement>
  ) {
    const input =
      event.currentTarget;

    const file =
      input.files?.[0];

    if (!file) {
      setReceiptInfo(
        null
      );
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

      input.value =
        "";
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

        input.value =
          "";
        return;
      }

      const dataTransfer =
        new DataTransfer();

      dataTransfer.items.add(
        compressedFile
      );

      input.files =
        dataTransfer.files;

      const originalMB =
        (
          file.size /
          1024 /
          1024
        ).toFixed(2);

      const finalMB =
        (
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
      (current) =>
        current.includes(
          memberId
        )
          ? current.filter(
              (id) =>
                id !==
                memberId
            )
          : [
              ...current,
              memberId,
            ]
    );
  }

  function updateSplit(
    memberId: string,
    value: string
  ) {
    setSplitValues(
      (current) => ({
        ...current,
        [memberId]:
          value,
      })
    );
  }

  function addItem() {
    setItems(
      (current) => [
        ...current,
        {
          key:
            crypto.randomUUID(),
          name: "",
          quantity: "1",
          totalAmount: "",
          memberIds:
            members.map(
              (member) =>
                member.id
            ),
        },
      ]
    );
  }

  function removeItem(
    key: string
  ) {
    setItems(
      (current) =>
        current.filter(
          (item) =>
            item.key !== key
        )
    );
  }

  function updateItem(
    key: string,
    patch:
      Partial<EditableItem>
  ) {
    setItems(
      (current) =>
        current.map(
          (item) =>
            item.key ===
            key
              ? {
                  ...item,
                  ...patch,
                }
              : item
        )
    );
  }

  function toggleItemMember(
    key: string,
    memberId: string
  ) {
    setItems(
      (current) =>
        current.map(
          (item) => {
            if (
              item.key !==
              key
            ) {
              return item;
            }

            const memberIds =
              item.memberIds.includes(
                memberId
              )
                ? item.memberIds.filter(
                    (id) =>
                      id !==
                      memberId
                  )
                : [
                    ...item.memberIds,
                    memberId,
                  ];

            return {
              ...item,
              memberIds,
            };
          }
        )
    );
  }

  function assignItemEveryone(
    key: string
  ) {
    updateItem(
      key,
      {
        memberIds:
          members.map(
            (member) =>
              member.id
          ),
      }
    );
  }

  function assignItemPayer(
    key: string
  ) {
    updateItem(
      key,
      {
        memberIds:
          paidBy
            ? [paidBy]
            : [],
      }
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
    Number(
      amount
    ) || 0;

  const splitValid =
    Math.abs(
      assignedTotal -
        target
    ) < 0.001;

  return (
    <form
      action={
        formAction
      }
      className="mt-7 space-y-5"
    >
      <input
        type="hidden"
        name="isItemized"
        value={
          isItemized
            ? "true"
            : "false"
        }
      />

      {isItemized && (
        <input
          type="hidden"
          name="itemizedData"
          value={
            itemizedPayload
          }
        />
      )}

      {isItemized && (
  <input
    type="hidden"
    name="itemizedAdjustment"
    value={
      itemizedAdjustment.toFixed(
        2
      )
    }
  />
)}

      {state.error && (
        <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {isItemized && (
        <div className="rounded-[14px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-4 py-3">
          <p className="text-xs font-semibold text-[var(--accent)]">
            Editing itemized expense
          </p>

          <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
            Change individual items or roommate assignments. The final roommate split will be recalculated automatically.
          </p>
        </div>
      )}

      {/* DETAILS */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Expense details
        </p>

        <div className="space-y-4">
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
              maxLength={
                100
              }
              className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Amount
            </label>

            <div className="flex overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--background)] transition focus-within:border-[var(--accent)]">
              <span className="flex items-center border-r border-[var(--border)] px-4 text-sm text-[var(--text-muted)]">
                {currencySymbol(currency)}
              </span>

              <input
                name="amount"
                value={
  isItemized
    ? itemizedExpenseTotal.toFixed(
        2
      )
    : amount
}
                onChange={
                  (event) => {
                    if (
                      !isItemized
                    ) {
                      setAmount(
                        event
                          .target
                          .value
                      );
                    }
                  }
                }
                readOnly={
                  isItemized
                }
                type="number"
                step="0.01"
                min="0.01"
                required
                className={`w-full bg-transparent px-4 py-3 text-sm text-[var(--text-primary)] outline-none ${
                  isItemized
                    ? "cursor-not-allowed text-[var(--text-secondary)]"
                    : ""
                }`}
              />
            </div>

            {isItemized && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Calculated automatically from items and any receipt adjustment.
              </p>
            )}
          </div>

          <CurrencyRateField
            baseCurrency={baseCurrency}
            currency={currency}
            onCurrencyChange={setCurrency}
            rate={fxRate}
            onRateChange={setFxRate}
            amount={
              isItemized
                ? itemizedExpenseTotal
                : Number(amount) || 0
            }
            initial={{
              currency: initialCurrency,
              rate: initialFxRate,
            }}
          />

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

              {customCategories.length >
                0 && (
                <optgroup label="Custom categories">
                  {customCategories.map(
                    (
                      customCategory
                    ) => (
                      <option
                        key={
                          customCategory.id
                        }
                        value={customCategory.name
                          .trim()
                          .toLowerCase()}
                      >
                        {
                          customCategory.emoji
                        }{" "}
                        {
                          customCategory.name
                        }
                      </option>
                    )
                  )}
                </optgroup>
              )}
            </select>
          </div>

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

            {/* BALANCE GROUP */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Balance type
        </p>

        <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
          Choose whether this belongs with major bills or everyday spending.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              setBalanceGroup(
                "big_bill"
              )
            }
            className={`rounded-[14px] border px-3 py-3 text-left transition ${
              balanceGroup ===
              "big_bill"
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--background)]"
            }`}
          >
            <p className="text-xs font-semibold">
              🏠 Big bill
            </p>

            <p className="mt-1 text-[10px] leading-4 text-[var(--text-muted)]">
              Rent, utilities and major costs
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setBalanceGroup(
                "daily"
              )
            }
            className={`rounded-[14px] border px-3 py-3 text-left transition ${
              balanceGroup ===
              "daily"
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)]"
                : "border-[var(--border)] bg-[var(--background)]"
            }`}
          >
            <p className="text-xs font-semibold">
              🛒 Daily spend
            </p>

            <p className="mt-1 text-[10px] leading-4 text-[var(--text-muted)]">
              Groceries, food and smaller purchases
            </p>
          </button>
        </div>

        <input
          type="hidden"
          name="balanceGroup"
          value={
            balanceGroup
          }
        />
      </section>

      {/* PAYER */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
          Who paid?
        </label>

        <select
          name="paidBy"
          value={
            paidBy
          }
          onChange={
            (event) =>
              setPaidBy(
                event.target
                  .value
              )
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

      {/* ITEMIZED EDITOR */}

      {isItemized ? (
        <section>
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Items
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Each item can belong to one or more roommates.
              </p>
            </div>

            <button
              type="button"
              onClick={
                addItem
              }
              className="shrink-0 rounded-[12px] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)]"
            >
              + Add item
            </button>
          </div>

          <div className="space-y-3">
            {items.map(
              (
                item,
                itemIndex
              ) => (
                <div
                  key={
                    item.key
                  }
                  className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold">
                      Item{" "}
                      {
                        itemIndex +
                        1
                      }
                    </p>

                    {items.length >
                      1 && (
                      <button
                        type="button"
                        onClick={() =>
                          removeItem(
                            item.key
                          )
                        }
                        className="text-xs font-medium text-[var(--danger)]"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="mb-1.5 block text-xs text-[var(--text-muted)]">
                        Item name
                      </label>

                      <input
                        value={
                          item.name
                        }
                        onChange={
                          (
                            event
                          ) =>
                            updateItem(
                              item.key,
                              {
                                name:
                                  event
                                    .target
                                    .value,
                              }
                            )
                        }
                        maxLength={
                          120
                        }
                        placeholder="Milk"
                        className="w-full rounded-[12px] border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1.5 block text-xs text-[var(--text-muted)]">
                          Quantity
                        </label>

                        <input
                          value={
                            item.quantity
                          }
                          onChange={
                            (
                              event
                            ) =>
                              updateItem(
                                item.key,
                                {
                                  quantity:
                                    event
                                      .target
                                      .value,
                                }
                              )
                          }
                          type="number"
                          step="0.01"
                          min="0.01"
                          className="w-full rounded-[12px] border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs text-[var(--text-muted)]">
                          Unit price
                        </label>

                        <div className="flex overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--background)]">
                          <span className="flex items-center border-r border-[var(--border)] px-2.5 text-xs text-[var(--text-muted)]">
                            {currencySymbol(currency)}
                          </span>

                          <input
                            value={
                              item.totalAmount
                            }
                            onChange={
                              (
                                event
                              ) =>
                                updateItem(
                                  item.key,
                                  {
                                    totalAmount:
                                      event
                                        .target
                                        .value,
                                  }
                                )
                            }
                            type="number"
                            step="0.01"
                            min="0"
                            className="w-full bg-transparent px-3 py-2.5 text-sm outline-none"
                          />
                        </div>
                      </div>
                    </div>

<div className="flex items-center justify-between rounded-[12px] bg-[var(--background)] px-3 py-2.5">
  <span className="text-[11px] text-[var(--text-muted)]">
    Item total
  </span>

  <span className="text-xs font-semibold text-[var(--text-primary)]">
    {formatMoney((
      (Number(
        item.quantity
      ) || 0) *
      (Number(
        item.totalAmount
      ) || 0)
    ), currency)}
  </span>
</div>
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-xs font-medium text-[var(--text-muted)]">
                          Who shares this item?
                        </p>

                        <span className="text-[10px] text-[var(--text-muted)]">
                          {
                            item.memberIds.length
                          }{" "}
                          selected
                        </span>
                      </div>

                      <div className="mb-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            assignItemEveryone(
                              item.key
                            )
                          }
                          className="rounded-[10px] border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-[11px] font-medium"
                        >
                          Everyone
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            assignItemPayer(
                              item.key
                            )
                          }
                          className="rounded-[10px] border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-[11px] font-medium"
                        >
                          Only payer
                        </button>
                      </div>

                      <div className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--background)]">
                        {members.map(
                          (
                            member,
                            memberIndex
                          ) => {
                            const selected =
                              item.memberIds.includes(
                                member.id
                              );

                            return (
                              <label
                                key={
                                  member.id
                                }
                                className={`flex cursor-pointer items-center gap-3 px-3 py-3 ${
                                  memberIndex >
                                  0
                                    ? "border-t border-[var(--border)]"
                                    : ""
                                } ${
                                  selected
                                    ? "bg-[var(--accent-soft)]"
                                    : ""
                                }`}
                              >
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[9px] font-semibold">
                                  {initials(
                                    member.display_name
                                  )}
                                </div>

                                <span className="min-w-0 flex-1 truncate text-xs font-medium">
                                  {
                                    member.display_name
                                  }
                                </span>

                                <input
                                  type="checkbox"
                                  checked={
                                    selected
                                  }
                                  onChange={() =>
                                    toggleItemMember(
                                      item.key,
                                      member.id
                                    )
                                  }
                                  className="h-4 w-4 accent-[var(--accent)]"
                                />
                              </label>
                            );
                          }
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>

          <div
  className={`mt-3 space-y-2 rounded-[14px] border px-4 py-3 ${
    itemizedValid
      ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
      : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
  }`}
>
  <div className="flex items-center justify-between">
    <span className="text-xs text-[var(--text-secondary)]">
      Items subtotal
    </span>

    <span className="text-sm font-semibold">
      {formatMoney(itemTotal, currency)}
    </span>
  </div>

  {Math.abs(
    itemizedAdjustment
  ) > 0.0001 && (
    <div className="flex items-center justify-between">
      <span className="text-xs text-[var(--text-secondary)]">
        Receipt adjustment
      </span>

      <span className="text-sm font-semibold">
        {itemizedAdjustment >
        0
          ? "+"
          : "-"}
        {formatMoney(Math.abs(
          itemizedAdjustment
        ), currency)}
      </span>
    </div>
  )}

  <div className="border-t border-[var(--border)] pt-2">
    <div className="flex items-center justify-between">
      <span
        className={`text-xs font-medium ${
          itemizedValid
            ? "text-[var(--accent)]"
            : "text-[var(--warning)]"
        }`}
      >
        Expense total
      </span>

      <span
        className={`text-sm font-semibold ${
          itemizedValid
            ? "text-[var(--accent)]"
            : "text-[var(--warning)]"
        }`}
      >
        {formatMoney(itemizedExpenseTotal, currency)}
      </span>
    </div>
  </div>

  {!itemizedValid && (
    <p className="text-xs text-[var(--warning)]">
      Every item needs a name, valid quantity, amount and at least one roommate.
    </p>
  )}
</div>
        </section>
      ) : (
        <>
          {/* NORMAL PARTICIPANTS */}

          <section>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                  Who was involved?
                </p>

                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Existing normal expenses are edited using exact {currencySymbol(currency)} amounts.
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

                  return (
                    <label
                      key={
                        member.id
                      }
                      className={`flex cursor-pointer items-center gap-3 px-4 py-4 transition ${
                        index > 0
                          ? "border-t border-[var(--border)]"
                          : ""
                      } ${
                        selected
                          ? "bg-[var(--accent-soft)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-semibold">
                        {initials(
                          member.display_name
                        )}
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

          <section>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Split amounts
              </p>

              <span className="text-xs text-[var(--text-muted)]">
                Exact {currencySymbol(currency)}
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
                      {currencySymbol(currency)}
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
                      onChange={
                        (event) =>
                          updateSplit(
                            member.id,
                            event
                              .target
                              .value
                          )
                      }
                      className="w-20 rounded-[11px] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-right text-sm outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                )
              )}
            </div>

            <div
              className={`mt-2 rounded-[14px] border px-4 py-3 ${
                splitValid
                  ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
                  : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <span
                  className={`text-xs ${
                    splitValid
                      ? "text-[var(--accent)]"
                      : "text-[var(--warning)]"
                  }`}
                >
                  Assigned
                </span>

                <span
                  className={`text-sm font-semibold ${
                    splitValid
                      ? "text-[var(--accent)]"
                      : "text-[var(--warning)]"
                  }`}
                >
                  {formatMoney(assignedTotal, currency)}
                </span>
              </div>

              {!splitValid &&
                target >
                  0 && (
                  <p className="mt-2 text-xs text-[var(--warning)]">
                    Must equal {formatMoney(target, currency)}
                  </p>
                )}
            </div>
          </section>
        </>
      )}

      {/* RECEIPT */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-xs font-medium text-[var(--text-muted)]">
          Receipt
        </p>

        {expense.receipt_url &&
        receiptSignedUrl ? (
          <div className="mt-3 space-y-3">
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
            className={`mt-3 text-xs leading-5 ${
              receiptInfo.includes(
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
          maxLength={
            500
          }
          defaultValue={
            expense.notes ||
            ""
          }
          placeholder="Optional"
          className="mt-2 w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </section>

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
            (isItemized
              ? !itemizedValid
              : selectedMembers.length ===
                  0 ||
                !splitValid)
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