"use client";

import Link from "next/link";
import {
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import CurrencyRateField from "../../currency-rate-field";
import {
  useActionState,
  useMemo,
  useRef,
  useState,
} from "react";

import { createExpense } from "./actions";

// The OCR client + receipt parser (~3k lines) and the image
// preparation helpers are loaded only when a receipt is picked.
import type {
  ReceiptOcrResult,
} from "@/lib/receipt-ocr";

import { useRouter } from "next/navigation";

type Member = {
  id: string;
  display_name: string;
};

type CustomCategory = {
  id: string;
  name: string;
  emoji: string;
};

type SplitMethod =
  | "equal"
  | "exact"
  | "percentage"
  | "shares";

type ItemizedItem = {
  id: string;
  name: string;
  quantity: string;
  totalAmount: string;
  memberIds: string[];
};

type ExpensePrefill = {
  recurringBillId?: string;
  source:
    | "recurring"
    | "duplicate";
    balanceGroup:
  | "big_bill"
  | "daily";
  title: string;
  category: string;
  amount: string;
  currency?: string;
  fxRate?: string;
  paidBy: string;
  splitMethod: SplitMethod;
  participantIds: string[];
  splitValues: Record<
    string,
    string
  >;
  notes: string;
  isItemized?: boolean;
  itemizedAdjustment?: number;
  itemizedItems?: {
    name: string;
    quantity: string;
    totalAmount: string;
    memberIds: string[];
  }[];
};


const initialExpenseState = {
  error: null as string | null,
};

export default function ExpenseForm({
  currency: baseCurrency,
  houseId,
  members,
  customCategories,
  prefill,
}: {
  currency: string;
  houseId: string;
  members: Member[];
  customCategories: CustomCategory[];
  prefill?: ExpensePrefill;
}) {
  const [currency, setCurrency] =
    useState(
      prefill?.currency ||
        baseCurrency
    );

  const [fxRate, setFxRate] =
    useState(
      prefill?.fxRate || ""
    );

  const [
    selectedMembers,
    setSelectedMembers,
  ] = useState<string[]>(
    prefill?.participantIds?.length
      ? prefill.participantIds
      : members.map(
        (member) => member.id
      )
  );

  const [
    splitMethod,
    setSplitMethod,
  ] = useState<SplitMethod>(
    prefill?.splitMethod ||
    "equal"
  );

  const [title, setTitle] =
    useState(
      prefill?.title || ""
    );

  const [category, setCategory] =
    useState(
      prefill?.category ||
      "other"
    );

    const [
  balanceGroup,
  setBalanceGroup,
] = useState<
  "big_bill" | "daily"
>(
  prefill?.source ===
    "recurring"
    ? "big_bill"
    : prefill?.balanceGroup ||
      "daily"
);

  const [expenseDate, setExpenseDate] =
    useState(
      new Date()
        .toISOString()
        .split("T")[0]
    );

  const [
    ocrResult,
    setOcrResult,
  ] = useState<ReceiptOcrResult | null>(
    null
  );

  const [
    scanningReceipt,
    setScanningReceipt,
  ] = useState(false);

  const [
    ocrProgress,
    setOcrProgress,
  ] = useState(0);

  const [
    ocrStatus,
    setOcrStatus,
  ] = useState("");

  const [amount, setAmount] =
    useState(
      prefill?.amount || ""
    );

    const [
  paidBy,
  setPaidBy,
] = useState(
  prefill?.paidBy ||
    members[0]?.id ||
    ""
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
    prefill?.splitValues || {}
  );

const router = useRouter();

  const detailsSectionRef =
  useRef<HTMLElement | null>(
    null
  );

const itemsSectionRef =
  useRef<HTMLElement | null>(
    null
  );

  const initialIsItemized =
  prefill?.isItemized === true;

const [
  isItemized,
  setIsItemized,
] = useState<boolean>(
  initialIsItemized
);

  const [
  itemizedItems,
  setItemizedItems,
] = useState<ItemizedItem[]>(
  initialIsItemized &&
  prefill?.itemizedItems?.length
    ? prefill.itemizedItems.map(
        (item, index) => ({
          id: `prefill-item-${index}`,
          name: item.name,
          quantity: item.quantity,
          totalAmount: item.totalAmount,
          memberIds: item.memberIds,
        })
      )
    : [
        {
          id: "item-1",
          name: "",
          quantity: "1",
          totalAmount: "",
          memberIds: members.map(
            (member) =>
              member.id
          ),
        },
      ]
);


  const [
    itemizedAdjustment,
    setItemizedAdjustment,
  ] = useState(
    prefill?.itemizedAdjustment ??
      0
  );

  const boundAction =
    createExpense.bind(
      null,
      houseId
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundAction,
    initialExpenseState
  );


  async function runReceiptOcr(
  file: File
) {
  const supportedOcrTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (
    !supportedOcrTypes.includes(
      file.type
    )
  ) {
    setOcrResult(null);

    setReceiptInfo(
      "Receipt attached. Smart scan currently works best with JPG, PNG or WebP images."
    );

    return;
  }

  /*
   * Always reset scan state
   * before starting a new OCR request.
   */
  setScanningReceipt(true);
  setOcrResult(null);
  setOcrProgress(0);

  setOcrStatus(
    "Preparing smart scan..."
  );

  try {
    const { scanReceipt } =
      await import(
        "@/lib/receipt-ocr"
      );

    const result =
      await scanReceipt(
        file,
        (
          progress,
          status
        ) => {
          /*
           * Don't let the library's final
           * 100% callback control the
           * completed UI state.
           */
          if (
            progress < 100
          ) {
            setOcrProgress(
              progress
            );

            setOcrStatus(
              status
            );
          }
        }
      );

    /*
     * OCR + parsing has now actually
     * returned successfully.
     */
    setOcrResult(
      result
    );

    setOcrProgress(
      100
    );

    setOcrStatus(
      "Receipt scanned"
    );

    /*
     * Explicitly leave scanning state
     * after the result has been received.
     */
    setScanningReceipt(
      false
    );
  } catch (error) {
    console.error(
      "Receipt OCR failed:",
      error
    );

    setOcrResult(
      null
    );

    setOcrProgress(
      0
    );

    setOcrStatus(
      error instanceof Error
        ? error.message
        : "Could not read receipt automatically"
    );

    setScanningReceipt(
      false
    );
  }
}

  function applyOcrSuggestions() {
    if (!ocrResult) {
      return;
    }

    if (ocrResult.title) {
      setTitle(
        ocrResult.title
      );
    }

    if (ocrResult.amount) {
      setAmount(
        ocrResult.amount
      );
    }

    if (ocrResult.category) {
      setCategory(
        ocrResult.category
      );
    }

    if (ocrResult.date) {
      setExpenseDate(
        ocrResult.date
      );
    }

    window.setTimeout(
  () => {
    detailsSectionRef.current?.scrollIntoView(
      {
        behavior:
          "smooth",
        block:
          "start",
      }
    );
  },
  50
);
  }


  function importReceiptToGroceries() {
  if (
    !ocrResult ||
    ocrResult.items.length === 0
  ) {
    return;
  }

  const payload = {
    title:
      ocrResult.title
        ? `${ocrResult.title} groceries`
        : "Receipt groceries",

    date:
      ocrResult.date || "",

    items:
      ocrResult.items
        .filter(
          (item) =>
            item.name.trim() &&
            item.total !== null
        )
        .map(
          (item) => ({
            name:
              item.name.trim(),

            quantity:
              item.quantity || 1,

            amount:
              item.total ?? 0,
          })
        ),
  };

  if (
    payload.items.length === 0
  ) {
    return;
  }

  sessionStorage.setItem(
    "hisab-lah-receipt-grocery-import",
    JSON.stringify(
      payload
    )
  );

  router.push(
    `/house/${houseId}/groceries/new?fromReceipt=1`
  );
}

  function useDetectedItems() {
  if (
    !ocrResult ||
    ocrResult.items.length === 0
  ) {
    return;
  }

  // Apply the reliable receipt-level fields too.
  if (ocrResult.title) {
    setTitle(
      ocrResult.title
    );
  }

  if (ocrResult.amount) {
    setAmount(
      ocrResult.amount
    );
  }

  if (ocrResult.category) {
    setCategory(
      ocrResult.category
    );
  }

  if (ocrResult.date) {
    setExpenseDate(
      ocrResult.date
    );
  }

  const importedItems: ItemizedItem[] =
    ocrResult.items.map(
      (item, index) => ({
        id: `ocr-${Date.now()}-${index}`,

        name:
          item.name,

        quantity:
          String(
            item.quantity || 1
          ),

        totalAmount:
  item.total !== null
    ? (
        item.total /
        Math.max(
          item.quantity || 1,
          0.01
        )
      ).toFixed(2)
    : "",

        // Start shared by everyone.
        // User can edit this in the existing item review UI.
        memberIds:
          members.map(
            (member) =>
              member.id
          ),
      })
    );
    
  setItemizedItems(
  importedItems
);

const detectedItemsTotal =
  ocrResult.items.reduce(
    (sum, item) =>
      sum +
      (item.total ?? 0),
    0
  );

const detectedReceiptTotal =
  Number(
    ocrResult.amount
  );

const adjustment =
  Number.isFinite(
    detectedReceiptTotal
  )
    ? Math.round(
        (
          detectedReceiptTotal -
          detectedItemsTotal
        ) *
          100
      ) / 100
    : 0;

setItemizedAdjustment(
  Math.abs(adjustment) <= 1
    ? adjustment
    : 0
);

setIsItemized(true);

  window.setTimeout(
  () => {
    itemsSectionRef.current?.scrollIntoView(
      {
        behavior:
          "smooth",
        block:
          "start",
      }
    );
  },
  100
);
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

    setOcrResult(null);
setOcrProgress(0);
setOcrStatus("");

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
      const { prepareReceiptImage } =
        await import(
          "@/lib/receipt-image"
        );

      const prepared =
  await prepareReceiptImage(
    file
  );

const preparedFile =
  prepared.file;

if (
  preparedFile.size >
  maxUploadBytes
) {
  setReceiptInfo(
    "Receipt is still over 10 MB after processing. Choose a smaller image."
  );

  input.value = "";
  return;
}

const dataTransfer =
  new DataTransfer();

dataTransfer.items.add(
  preparedFile
);

input.files =
  dataTransfer.files;


      const originalMB = (
  prepared.originalBytes /
  1024 /
  1024
).toFixed(2);

const finalMB = (
  prepared.finalBytes /
  1024 /
  1024
).toFixed(2);

if (
  prepared.finalBytes <
  prepared.originalBytes
) {
  setReceiptInfo(
    `${preparedFile.name} • ${originalMB} MB → ${finalMB} MB`
  );
} else {
  setReceiptInfo(
    `${preparedFile.name} • ${finalMB} MB`
  );
}

await runReceiptOcr(
  preparedFile
);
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

  function selectEveryone() {
  setSelectedMembers(
    members.map(
      (member) => member.id
    )
  );
}

function clearParticipants() {
  setSelectedMembers([]);
}

function selectOnlyPayer(
  payerId: string
) {
  if (!payerId) {
    return;
  }

  setSelectedMembers([
    payerId,
  ]);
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

  function updateSplitValue(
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

  const itemizedTotal =
  itemizedItems.reduce(
    (
      total,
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
        total +
        quantity *
          unitPrice
      );
    },
    0
  );

  const itemizedMemberIds =
    Array.from(
      new Set(
        itemizedItems.flatMap(
          (item) =>
            item.memberIds
        )
      )
    );

  const itemizedHasInvalidItem =
    itemizedItems.some(
      (item) =>
        !item.name.trim() ||
        !Number.isFinite(
          Number(item.quantity)
        ) ||
        Number(item.quantity) <= 0 ||
        !Number.isFinite(
          Number(
            item.totalAmount
          )
        ) ||
        Number(
          item.totalAmount
        ) < 0 ||
        item.memberIds.length === 0
    );

  const itemizedExpenseTotal =
    Math.round(
      (
        itemizedTotal +
        itemizedAdjustment
      ) *
        100
    ) / 100;

  const numericAmount =
    isItemized
      ? itemizedExpenseTotal
      : Number(amount) || 0;

  const exactTotal =
    selectedMemberObjects.reduce(
      (
        total,
        member
      ) =>
        total +
        (Number(
          splitValues[
          member.id
          ]
        ) || 0),
      0
    );

  const percentageTotal =
    selectedMemberObjects.reduce(
      (
        total,
        member
      ) =>
        total +
        (Number(
          splitValues[
          member.id
          ]
        ) || 0),
      0
    );

  const sharesTotal =
    selectedMemberObjects.reduce(
      (
        total,
        member
      ) =>
        total +
        (Number(
          splitValues[
          member.id
          ]
        ) || 0),
      0
    );


    function fillExactEqually() {
  if (
    selectedMembers.length === 0 ||
    numericAmount <= 0
  ) {
    return;
  }

  const totalCents =
    Math.round(
      numericAmount * 100
    );

  const baseCents =
    Math.floor(
      totalCents /
        selectedMembers.length
    );

  const remainder =
    totalCents %
    selectedMembers.length;

  const nextValues: Record<
    string,
    string
  > = {
    ...splitValues,
  };

  selectedMembers.forEach(
    (memberId, index) => {
      const cents =
        baseCents +
        (index < remainder
          ? 1
          : 0);

      nextValues[
        memberId
      ] = (
        cents / 100
      ).toFixed(2);
    }
  );

  setSplitValues(
    nextValues
  );
}

  function addItemizedItem() {
    setItemizedItems(
      (current) => [
        ...current,
        {
          id: `${Date.now()}-${Math.random()}`,
          name: "",
          quantity: "1",
          totalAmount: "",
          memberIds: members.map(
            (member) =>
              member.id
          ),
        },
      ]
    );
  }

  function removeItemizedItem(
    itemId: string
  ) {
    setItemizedItems(
      (current) =>
        current.length <= 1
          ? current
          : current.filter(
              (item) =>
                item.id !==
                itemId
            )
    );
  }

  function updateItemizedItem(
    itemId: string,
    field:
      | "name"
      | "quantity"
      | "totalAmount",
    value: string
  ) {
    setItemizedItems(
      (current) =>
        current.map(
          (item) =>
            item.id === itemId
              ? {
                  ...item,
                  [field]:
                    value,
                }
              : item
        )
    );
  }

  function toggleItemMember(
    itemId: string,
    memberId: string
  ) {
    setItemizedItems(
      (current) =>
        current.map(
          (item) => {
            if (
              item.id !==
              itemId
            ) {
              return item;
            }

            const selected =
              item.memberIds.includes(
                memberId
              );

            return {
              ...item,
              memberIds: selected
                ? item.memberIds.filter(
                    (id) =>
                      id !==
                      memberId
                  )
                : [
                    ...item.memberIds,
                    memberId,
                  ],
            };
          }
        )
    );
  }

  function assignItemToEveryone(
    itemId: string
  ) {
    setItemizedItems(
      (current) =>
        current.map(
          (item) =>
            item.id === itemId
              ? {
                  ...item,
                  memberIds:
                    members.map(
                      (member) =>
                        member.id
                    ),
                }
              : item
        )
    );
  }

  function assignItemToPayer(
    itemId: string
  ) {
    if (!paidBy) {
      return;
    }

    setItemizedItems(
      (current) =>
        current.map(
          (item) =>
            item.id === itemId
              ? {
                  ...item,
                  memberIds: [
                    paidBy,
                  ],
                }
              : item
        )
    );
  }

  const serializedItemizedData =
  JSON.stringify(
    itemizedItems.map(
      (item) => {
        const quantity =
          Number(
            item.quantity
          );

        const unitPrice =
          Number(
            item.totalAmount
          );

        return {
          name:
            item.name.trim(),

          quantity,

          totalAmount:
            Math.round(
              quantity *
                unitPrice *
                100
            ) / 100,

          memberIds:
            item.memberIds,
        };
      }
    )
  );

  return (
    <form
      action={formAction}
      className="mt-7 space-y-5"
    >
      {prefill?.recurringBillId && (
  <input
    type="hidden"
    name="recurringBillId"
    value={
      prefill.recurringBillId
      
    }
  />
)}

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
          name="itemizedAdjustment"
          value={
            itemizedAdjustment.toFixed(
              2
            )
          }
        />
      )}

      {isItemized && (
        <input
          type="hidden"
          name="itemizedData"
          value={
            serializedItemizedData
          }
        />
      )}

      {/* ERROR */}

      {state.error && (
        <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {/* DETAILS */}

      <section
  ref={detailsSectionRef}
  className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
>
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
              required
              maxLength={100}
              value={title}
onChange={(e) =>
  setTitle(
    e.target.value
  )
}
              placeholder="Electricity bill"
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
                onChange={(e) => {
                  if (!isItemized) {
                    setAmount(
                      e.target.value
                    );
                  }
                }}
                readOnly={
                  isItemized
                }
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                className="w-full bg-transparent px-4 py-3 text-sm text-[var(--text-primary)] outline-none"
              />
            </div>
          </div>

          {/* CURRENCY + EXCHANGE RATE */}

          <CurrencyRateField
            baseCurrency={baseCurrency}
            currency={currency}
            onCurrencyChange={setCurrency}
            rate={fxRate}
            onRateChange={setFxRate}
            amount={
              isItemized
                ? itemizedExpenseTotal
                : numericAmount
            }
          />

          {/* CATEGORY */}

          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
              Category
            </label>

            <select
              name="category"
              value={category}
onChange={(e) =>
  setCategory(
    e.target.value
  )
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
          key={
            customCategory.id
          }
          value={
            customCategory.name
              .trim()
              .toLowerCase()
          }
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
              value={expenseDate}
onChange={(e) =>
  setExpenseDate(
    e.target.value
  )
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
          Keep major household bills separate from everyday shared spending.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={
              prefill?.source ===
              "recurring"
            }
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
              Rent, utilities, Wi-Fi and major household costs
            </p>
          </button>

          <button
            type="button"
            disabled={
              prefill?.source ===
              "recurring"
            }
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
              Groceries, food, outings and smaller shared purchases
            </p>
          </button>
        </div>

        {prefill?.source ===
          "recurring" && (
          <p className="mt-3 text-[11px] text-[var(--warning)]">
            Recurring bills are automatically treated as Big bills.
          </p>
        )}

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
  required
  value={paidBy}
  onChange={(e) =>
    setPaidBy(
      e.target.value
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
      </section>

      {/* SPLIT STYLE */}

      <section>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Split style
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              setIsItemized(false)
            }
            className={`rounded-[14px] border px-3 py-3 text-xs font-medium transition ${
              !isItemized
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            Normal split
          </button>

          <button
            type="button"
            onClick={() =>
              setIsItemized(true)
            }
            className={`rounded-[14px] border px-3 py-3 text-xs font-medium transition ${
              isItemized
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            Split by items
          </button>
        </div>

        <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
          {isItemized
            ? "Add each item and choose who should share it. The expense total is calculated automatically."
            : "Split the full expense using equal, exact, percentage or shares."}
        </p>
      </section>

      {/* ITEMIZED SPLIT */}

      {isItemized && (
  <section
    ref={itemsSectionRef}
    className="space-y-3"
  >
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
                Items
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Shared items are divided equally between the roommates assigned to that item.
              </p>
            </div>

            <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">
              {formatMoney(itemizedExpenseTotal, currency)}
            </span>
          </div>

          {itemizedItems.map(
            (item, itemIndex) => (
              <div
                key={item.id}
                className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold">
                    Item {itemIndex + 1}
                  </p>

                  {itemizedItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        removeItemizedItem(
                          item.id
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
                    <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                      Item name
                    </label>

                    <input
                      type="text"
                      maxLength={120}
                      value={item.name}
                      onChange={(e) =>
                        updateItemizedItem(
                          item.id,
                          "name",
                          e.target.value
                        )
                      }
                      placeholder="Milk"
                      className="w-full rounded-[13px] border border-[var(--border)] bg-[var(--background)] px-3.5 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
  <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
    Qty
  </label>

  <div className="flex overflow-hidden rounded-[13px] border border-[var(--border)] bg-[var(--background)]">
    <button
      type="button"
      onClick={() => {
        const current =
          Number(
            item.quantity
          ) || 1;

        updateItemizedItem(
          item.id,
          "quantity",
          String(
            Math.max(
              1,
              current - 1
            )
          )
        );
      }}
      className="flex h-[46px] w-10 shrink-0 items-center justify-center border-r border-[var(--border)] text-lg font-medium text-[var(--text-secondary)] transition active:bg-[var(--surface-hover)]"
      aria-label="Decrease quantity"
    >
      −
    </button>

    <input
      type="number"
      inputMode="decimal"
      min="0.01"
      step="0.01"
      value={
        item.quantity
      }
      onChange={(e) =>
        updateItemizedItem(
          item.id,
          "quantity",
          e.target.value
        )
      }
      className="min-w-0 flex-1 bg-transparent px-2 py-3 text-center text-sm font-semibold text-[var(--text-primary)] outline-none"
    />

    <button
      type="button"
      onClick={() => {
        const current =
          Number(
            item.quantity
          ) || 0;

        updateItemizedItem(
          item.id,
          "quantity",
          String(
            current + 1
          )
        );
      }}
      className="flex h-[46px] w-10 shrink-0 items-center justify-center border-l border-[var(--border)] text-lg font-medium text-[var(--text-secondary)] transition active:bg-[var(--surface-hover)]"
      aria-label="Increase quantity"
    >
      +
    </button>
  </div>
</div>

                    <div className="min-w-0">
                      <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                        Unit price
                      </label>

                      <div className="flex min-w-0 overflow-hidden rounded-[13px] border border-[var(--border)] bg-[var(--background)] focus-within:border-[var(--accent)]">
                        <span className="flex items-center border-r border-[var(--border)] px-3 text-xs text-[var(--text-muted)]">
                          {currencySymbol(currency)}
                        </span>

                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={
                            item.totalAmount
                          }
                          onChange={(e) =>
                            updateItemizedItem(
                              item.id,
                              "totalAmount",
                              e.target.value
                            )
                          }
                          placeholder="0.00"
                          className="w-0 min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-[var(--text-primary)] outline-none"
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

                  <div className="border-t border-[var(--border)] pt-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium">
                          Who shares this item?
                        </p>

                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {item.memberIds.length} selected
                        </p>
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            assignItemToEveryone(
                              item.id
                            )
                          }
                          className="rounded-[9px] border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px] font-medium text-[var(--text-secondary)]"
                        >
                          Everyone
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            assignItemToPayer(
                              item.id
                            )
                          }
                          className="rounded-[9px] border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px] font-medium text-[var(--text-secondary)]"
                        >
                          Payer
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {members.map(
                        (member) => {
                          const selected =
                            item.memberIds.includes(
                              member.id
                            );

                          return (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() =>
                                toggleItemMember(
                                  item.id,
                                  member.id
                                )
                              }
                              className={`rounded-full border px-3 py-2 text-[11px] font-medium transition ${
                                selected
                                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "border-[var(--border)] bg-[var(--background)] text-[var(--text-secondary)]"
                              }`}
                            >
                              {member.display_name}
                            </button>
                          );
                        }
                      )}
                    </div>

                    {item.memberIds.length === 0 && (
                      <p className="mt-2 text-[11px] text-[var(--warning)]">
                        Select at least one roommate.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )
          )}

          <button
            type="button"
            onClick={addItemizedItem}
            className="w-full rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            + Add another item
          </button>

          <div
            className={`space-y-2 rounded-[14px] border px-4 py-3 ${
              itemizedTotal > 0 &&
              !itemizedHasInvalidItem
                ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
                : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-[var(--text-secondary)]">
                Items subtotal
              </span>

              <span className="shrink-0 text-sm font-semibold">
                {formatMoney(itemizedTotal, currency)}
              </span>
            </div>

            {Math.abs(
              itemizedAdjustment
            ) > 0.0001 && (
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-[var(--text-secondary)]">
                  Receipt adjustment
                </span>

                <span className="shrink-0 text-sm font-semibold">
                  {itemizedAdjustment > 0
                    ? "+"
                    : "-"}
                  {formatMoney(Math.abs(
                    itemizedAdjustment
                  ), currency)}
                </span>
              </div>
            )}

            <div className="border-t border-[var(--border)] pt-2">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium">
                    Expense total
                  </p>

                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    This becomes the saved expense amount.
                  </p>
                </div>

                <p className="shrink-0 text-base font-semibold">
                  {formatMoney(itemizedExpenseTotal, currency)}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {!isItemized && (
        <>

            {/* PARTICIPANTS */}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Who joined this expense?
            </p>

            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Select the roommates who should share this cost.
            </p>
          </div>

          <span className="shrink-0 text-xs text-[var(--text-muted)]">
            {selectedMembers.length} selected
          </span>
        </div>

                {/* QUICK PARTICIPANT CONTROLS */}

        <div className="mb-3 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Quick selection
            </p>

            <p className="text-[11px] font-medium text-[var(--accent)]">
              {selectedMembers.length}/{members.length}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={
                selectEveryone
              }
              className={`rounded-[11px] border px-2 py-2.5 text-[11px] font-medium transition ${
                selectedMembers.length ===
                members.length
                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              Everyone
            </button>

            <button
              type="button"
              onClick={() =>
                selectOnlyPayer(
                  paidBy
                )
              }
              className={`rounded-[11px] border px-2 py-2.5 text-[11px] font-medium transition ${
                selectedMembers.length ===
                  1 &&
                selectedMembers[0] ===
                  paidBy
                  ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              Only payer
            </button>

            <button
              type="button"
              onClick={
                clearParticipants
              }
              className={`rounded-[11px] border px-2 py-2.5 text-[11px] font-medium transition ${
                selectedMembers.length ===
                0
                  ? "border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              Clear
            </button>
          </div>
        </div>

        {/* MEMBER LIST */}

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
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                      selected
                        ? "border-[var(--accent)]/40 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {initials}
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


      {/* SPLIT METHOD */}

      <section>
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Split method
        </p>

        <div className="grid grid-cols-2 gap-2">
          {[
            [
              "equal",
              "Equal",
            ],
            [
              "exact",
              `Exact ${currencySymbol(currency)}`,
            ],
            [
              "percentage",
              "Percentage",
            ],
            [
              "shares",
              "Shares",
            ],
          ].map(
            ([
              value,
              label,
            ]) => (
              <button
                key={
                  value
                }
                type="button"
                onClick={() =>
                  setSplitMethod(
                    value as SplitMethod
                  )
                }
                className={`rounded-[14px] border px-3 py-3 text-xs font-medium transition ${splitMethod ===
                    value
                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  }`}
              >
                {label}
              </button>
            )
          )}
        </div>

        <input
          type="hidden"
          name="splitMethod"
          value={
            splitMethod
          }
        />
      </section>

      {/* EQUAL */}

      {splitMethod ===
        "equal" && (
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">
                  Equal split
                </p>

                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Divided evenly between selected roommates.
                </p>
              </div>

              {selectedMembers.length >
                0 &&
                numericAmount >
                0 && (
                  <p className="shrink-0 text-sm font-semibold">
                    {formatMoney((
                      numericAmount /
                      selectedMembers.length
                    ), currency)}
                  </p>
                )}
            </div>
          </div>
        )}

            {/* EXACT */}

      {splitMethod ===
        "exact" && (
          <div className="space-y-2">
            <div className="mb-3 flex items-center justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div>
                <p className="text-xs font-medium">
                  Quick fill
                </p>

                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Divide the total equally, then adjust anyone.
                </p>
              </div>

              <button
                type="button"
                onClick={
                  fillExactEqually
                }
                disabled={
                  selectedMembers.length ===
                    0 ||
                  numericAmount <= 0
                }
                className="shrink-0 rounded-[11px] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--accent)] transition disabled:cursor-not-allowed disabled:border-[var(--border)] disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
              >
                Fill equally
              </button>
            </div>

            {selectedMemberObjects.map(
              (member) => (
                <SplitInputRow
                  key={
                    member.id
                  }
                  member={
                    member
                  }
                  name={`split_${member.id}`}
                  value={
                    splitValues[
                      member.id
                    ] || ""
                  }
                  onChange={(
                    value
                  ) =>
                    updateSplitValue(
                      member.id,
                      value
                    )
                  }
                  prefix={currencySymbol(currency)}
                />
              )
            )}

            <SplitSummary
              currency={currency}
              label="Assigned"
              current={
                exactTotal
              }
              target={
                numericAmount
              }
              type="money"
            />
          </div>
        )}

      {/* PERCENTAGE */}

      {splitMethod ===
        "percentage" && (
          <div className="space-y-2">
            {selectedMemberObjects.map(
              (member) => (
                <SplitInputRow
                  key={
                    member.id
                  }
                  member={
                    member
                  }
                  name={`split_${member.id}`}
                  value={
                    splitValues[
                    member.id
                    ] || ""
                  }
                  onChange={(
                    value
                  ) =>
                    updateSplitValue(
                      member.id,
                      value
                    )
                  }
                  suffix="%"
                  max="100"
                />
              )
            )}

            <SplitSummary
              currency={currency}
              label="Total percentage"
              current={
                percentageTotal
              }
              target={100}
              type="percentage"
            />
          </div>
        )}

      {/* SHARES */}

      {splitMethod ===
        "shares" && (
          <div className="space-y-2">
            {selectedMemberObjects.map(
              (member) => (
                <SplitInputRow
                  key={
                    member.id
                  }
                  member={
                    member
                  }
                  name={`split_${member.id}`}
                  value={
                    splitValues[
                    member.id
                    ] || ""
                  }
                  onChange={(
                    value
                  ) =>
                    updateSplitValue(
                      member.id,
                      value
                    )
                  }
                  suffix="shares"
                />
              )
            )}

            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)]">
                  Total shares
                </span>

                <span className="text-sm font-semibold">
                  {sharesTotal.toFixed(
                    2
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        </>
      )}

      {/* RECEIPT */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-xs font-medium text-[var(--text-muted)]">
          Receipt
        </p>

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
  compressingReceipt ||
  scanningReceipt
}
            className="hidden"
          />
        </label>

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


        {scanningReceipt && (
  <div className="mt-4 rounded-[14px] border border-[var(--border)] bg-[var(--background)] p-4">
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold">
          Smart receipt scan
        </p>

        <p className="mt-1 text-xs text-[var(--text-muted)]">
          {ocrStatus}
        </p>
      </div>

      <span className="text-xs font-semibold text-[var(--accent)]">
        {ocrProgress}%
      </span>
    </div>

    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-raised)]">
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-all"
        style={{
          width: `${Math.max(
            4,
            ocrProgress
          )}%`,
        }}
      />
    </div>
  </div>
)}

{!scanningReceipt &&
  !ocrResult &&
  ocrStatus && (
    <div className="mt-4 rounded-[14px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3">
      <p className="text-xs font-semibold text-[var(--danger)]">
        Smart scan failed
      </p>

      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
        {ocrStatus}
      </p>
    </div>
  )}

{ocrResult &&
  !scanningReceipt && (
    <div className="mt-4 rounded-[14px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--accent)]">
            Smart scan found details
          </p>

          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            OCR confidence:{" "}
            {ocrResult.confidence}%
          </p>
        </div>

        <span className="text-lg">
          ✨
        </span>
      </div>

      <div className="mt-3 space-y-2 text-xs">
        {ocrResult.title && (
          <OcrSuggestionRow
            label="Title"
            value={
              ocrResult.title
            }
          />
        )}

        {ocrResult.amount && (
          <OcrSuggestionRow
            label="Amount"
            value={formatMoney(
              Number(ocrResult.amount),
              currency
            )}
          />
        )}

        {ocrResult.date && (
          <OcrSuggestionRow
            label="Date"
            value={
              ocrResult.date
            }
          />
        )}

        {ocrResult.category && (
          <OcrSuggestionRow
            label="Category"
            value={
              ocrResult.category
            }
          />
        )}

        {ocrResult.receiptType ===
  "payment_slip" && (
    <OcrSuggestionRow
      label="Receipt type"
      value="Payment slip"
    />
)}

{ocrResult.items.length > 0 && (
  <OcrSuggestionRow
    label="Items"
    value={`${ocrResult.items.length} detected`}
  />
)}
      </div>

    {ocrResult.warnings.length >
  0 && (
  <div className="mt-3 rounded-[12px] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-3 py-2.5">
    <p className="text-[11px] font-semibold text-[var(--warning)]">
      Review needed
    </p>

    <div className="mt-1.5 space-y-1">
      {ocrResult.warnings.map(
        (
          warning,
          index
        ) => (
          <p
            key={`${warning}-${index}`}
            className="text-[10px] leading-4 text-[var(--text-secondary)]"
          >
            • {warning}
          </p>
        )
      )}
    </div>
  </div>
)}

<button
  type="button"
  onClick={
    applyOcrSuggestions
  }
  className="mt-4 w-full rounded-[12px] bg-[var(--accent)] py-3 text-xs font-semibold text-[#0b0c0e]"
>
  Use detected details
</button>

{ocrResult.items.length >
  0 &&
  ocrResult.receiptType !==
    "payment_slip" && (
    <button
      type="button"
      onClick={
        useDetectedItems
      }
      className="mt-2 w-full rounded-[12px] border border-[var(--accent)]/35 bg-[var(--background)] py-3 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--surface-hover)]"
    >
      Use {ocrResult.items.length} detected items
    </button>
  )}

{ocrResult.items.length >
  0 &&
  ocrResult.receiptType !==
    "payment_slip" && (
    <button
      type="button"
      onClick={
        importReceiptToGroceries
      }
      className="mt-2 w-full rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] py-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
    >
      Import items to Groceries
    </button>
  )}
      <p className="mt-2 text-center text-[10px] leading-4 text-[var(--text-muted)]">
        Check the detected details before saving.
      </p>
    </div>
  )}
      </section>

      {/* NOTES */}

      <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-xs font-medium text-[var(--text-muted)]">
          Notes
        </label>

        <textarea
          name="notes"
          defaultValue={
            prefill?.notes || ""
          }
          placeholder="Optional"
          rows={3}
          maxLength={500}
          className="mt-2 w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        />
      </section>

    

      {/* ACTIONS */}

      <div className="grid grid-cols-2 gap-2">
        <Link
          href={`/house/${houseId}/expenses`}
          className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={
  pending ||
  compressingReceipt ||
  scanningReceipt ||
  (isItemized
    ? itemizedItems.length === 0 ||
      itemizedMemberIds.length === 0 ||
      itemizedTotal <= 0 ||
      itemizedHasInvalidItem
    : selectedMembers.length === 0)
}
          className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {compressingReceipt
  ? "Preparing..."
  : scanningReceipt
  ? "Scanning..."
  : pending 
  ? "Saving..."
  : "Save expense"}
        </button>
      </div>
    </form>
  );
}

function SplitInputRow({
  member,
  name,
  value,
  onChange,
  prefix,
  suffix,
  max,
}: {
  member: Member;
  name: string;
  value: string;
  onChange: (
    value: string
  ) => void;
  prefix?: string;
  suffix?: string;
  max?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {member.display_name}
      </span>

      {prefix && (
        <span className="text-xs text-[var(--text-muted)]">
          {prefix}
        </span>
      )}

      <input
        name={name}
        type="number"
        step="0.01"
        min="0"
        max={max}
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
          )
        }
        placeholder={
          suffix ===
            "shares"
            ? "1"
            : "0"
        }
        className="w-20 rounded-[11px] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-right text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
      />

      {suffix && (
        <span className="text-xs text-[var(--text-muted)]">
          {suffix}
        </span>
      )}
    </div>
  );
}

function SplitSummary({
  currency,
  label,
  current,
  target,
  type,
}: {
  currency: string;
  label: string;
  current: number;
  target: number;
  type:
  | "money"
  | "percentage";
}) {
  const valid =
    Math.abs(
      current - target
    ) < 0.001;

  return (
    <div
      className={`rounded-[14px] border px-4 py-3 ${valid
          ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
          : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
        }`}
    >
      <div className="flex items-center justify-between gap-4">
        <span
          className={`text-xs ${valid
              ? "text-[var(--accent)]"
              : "text-[var(--warning)]"
            }`}
        >
          {label}
        </span>

        <span
          className={`text-sm font-semibold ${valid
              ? "text-[var(--accent)]"
              : "text-[var(--warning)]"
            }`}
        >
          {type ===
            "money"
            ? `${formatMoney(current, currency)}`
            : `${current.toFixed(
              2
            )}%`}
        </span>
      </div>

      {!valid &&
        target > 0 && (
          <p className="mt-2 text-xs text-[var(--warning)]">
            {type ===
              "money"
              ? `Must equal ${formatMoney(target, currency)}`
              : "Must equal 100%"}
          </p>
        )}
    </div>
  );
}

function OcrSuggestionRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[var(--text-muted)]">
        {label}
      </span>

      <span className="max-w-[65%] text-right font-medium text-[var(--text-secondary)]">
        {value}
      </span>
    </div>
  );
}