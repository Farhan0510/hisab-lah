"use client";

import Link from "next/link";
import { useConfirm } from "@/components/confirm-dialog";
import {
  CURRENCIES,
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import {
  useActionState,
  useMemo,
  useState,
} from "react";

import {
  deleteRecurringBill,
  toggleRecurringBill,
  updateRecurringBill,
  type RecurringBillEditState,
} from "./actions";

type Member = {
  id: string;
  display_name: string;
  user_id: string | null;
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

type BillData = {
  currency?: string;
  title: string;
  category: string;
  amount: string;
  paidBy: string;
  frequency: string;
  nextDueDate: string;
  notes: string;
  isActive: boolean;
  splitMethod: SplitMethod;
  participantIds: string[];
  splitValues: Record<string, string>;
};

const initialState: RecurringBillEditState = {
  error: null,
  success: null,
};

export default function RecurringBillEditForm({
  currency: baseCurrency,
  houseId,
  billId,
  members,
  customCategories,
  bill,
}: {
  currency: string;
  houseId: string;
  billId: string;
  members: Member[];
  customCategories: CustomCategory[];
  bill: BillData;
}) {
  const [currency, setCurrency] =
    useState(
      bill.currency ||
        baseCurrency
    );

  const [amount, setAmount] =
    useState(bill.amount);

  const [splitMethod, setSplitMethod] =
    useState<SplitMethod>(
      bill.splitMethod
    );

  const [
    selectedMembers,
    setSelectedMembers,
  ] = useState<string[]>(
    bill.participantIds
  );

  const [
    splitValues,
    setSplitValues,
  ] = useState<
    Record<string, string>
  >(bill.splitValues);

  const boundUpdate =
    updateRecurringBill.bind(
      null,
      houseId,
      billId
    );

  const [
    state,
    formAction,
    pending,
  ] = useActionState(
    boundUpdate,
    initialState
  );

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

  const numericAmount =
    Number(amount) || 0;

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

  const { confirm, dialog } =
    useConfirm();

  const [controlBusy, setControlBusy] =
    useState(false);

  const [controlError, setControlError] =
    useState<string | null>(null);

  async function runControl(
    action: () => Promise<
      { error: string } | undefined
    >
  ) {
    setControlBusy(true);
    setControlError(null);

    try {
      const result = await action();

      if (result?.error) {
        setControlError(result.error);
      }
    } catch {
      setControlError(
        "Something went wrong. Please try again."
      );
    } finally {
      setControlBusy(false);
    }
  }

  async function handleToggle() {
    const label =
      bill.isActive
        ? "pause"
        : "resume";

    await confirm(
      {
        title: `${bill.isActive ? "Pause" : "Resume"} this recurring bill?`,
        description: `Are you sure you want to ${label} this recurring bill?`,
        confirmLabel: bill.isActive
          ? "Pause"
          : "Resume",
      },
      () =>
        runControl(() =>
          toggleRecurringBill(
            houseId,
            billId,
            !bill.isActive
          )
        )
    );
  }

  async function handleDelete() {
    await confirm(
      {
        title:
          "Delete this recurring bill?",
        description:
          "Existing expenses already created from it will not be deleted.",
        confirmLabel: "Delete",
        variant: "danger",
      },
      () =>
        runControl(() =>
          deleteRecurringBill(
            houseId,
            billId
          )
        )
    );
  }

  return (
    <div className="mt-7">
      {dialog}

      <form
        action={formAction}
        className="space-y-5"
      >
        {/* ERROR */}

        {state.error && (
          <div className="rounded-[14px] bg-[var(--danger-soft)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--danger)]">
              {state.error}
            </p>
          </div>
        )}

        {/* SUCCESS */}

        {state.success && (
          <div className="rounded-[14px] bg-[var(--accent-soft)] px-4 py-3">
            <p className="text-xs font-medium text-[var(--accent)]">
              {state.success}
            </p>
          </div>
        )}

        {/* BASICS */}

        <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Bill details
          </p>

          <div className="space-y-4">

            {/* TITLE */}

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Bill name
              </label>

              <input
                name="title"
                type="text"
                required
                maxLength={100}
                defaultValue={
                  bill.title
                }
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="currency"
                className="mb-2 block text-xs font-medium text-[var(--text-muted)]"
              >
                Currency
              </label>

              <select
                id="currency"
                name="currency"
                value={currency}
                onChange={(e) =>
                  setCurrency(
                    e.target.value
                  )
                }
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              >
                {CURRENCIES.map(
                  (item) => (
                    <option
                      key={item.code}
                      value={item.code}
                    >
                      {item.symbol}{" "}
                      {item.code}
                      {item.code ===
                      baseCurrency
                        ? " (house currency)"
                        : ""}
                    </option>
                  )
                )}
              </select>

              {currency !==
                baseCurrency && (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Each time an expense is created from this bill you&apos;ll confirm that day&apos;s exchange rate to {baseCurrency}.
                </p>
              )}
            </div>

            {/* AMOUNT */}

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Usual amount
              </label>

              <div className="flex overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--background)] transition focus-within:border-[var(--accent)]">
                <span className="flex items-center border-r border-[var(--border)] px-4 text-sm text-[var(--text-muted)]">
                  {currencySymbol(currency)}
                </span>

                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) =>
                    setAmount(
                      e.target.value
                    )
                  }
                  className="w-full bg-transparent px-4 py-3 text-sm outline-none"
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
                  bill.category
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
          </div>
        </section>

        {/* SCHEDULE */}

        <section className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
            Schedule
          </p>

          <div className="space-y-4">

            {/* PAYER */}

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Usually paid by
              </label>

              <select
                name="paidBy"
                required
                defaultValue={
                  bill.paidBy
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

            {/* FREQUENCY */}

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Repeats
              </label>

              <select
                name="frequency"
                required
                defaultValue={
                  bill.frequency
                }
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              >
                <option value="weekly">
                  Every week
                </option>

                <option value="monthly">
                  Every month
                </option>

                <option value="yearly">
                  Every year
                </option>
              </select>
            </div>

            {/* DUE */}

            <div>
              <label className="mb-2 block text-xs font-medium text-[var(--text-muted)]">
                Next due date
              </label>

              <input
                name="nextDueDate"
                type="date"
                required
                defaultValue={
                  bill.nextDueDate
                }
                className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </section>

        {/* PARTICIPANTS */}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
              Who shares this bill?
            </p>

            <span className="text-xs text-[var(--text-muted)]">
              {selectedMembers.length} selected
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
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                        selected
                          ? "border-[var(--accent)]/40 text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {member.display_name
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
                        .toUpperCase()}
                    </div>

                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {
                        member.display_name
                      }
                    </span>

                    <input
                      name="participants"
                      type="checkbox"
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
                  className={`rounded-[14px] border px-3 py-3 text-xs font-medium transition ${
                    splitMethod ===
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
            name="splitMethod"
            type="hidden"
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

            <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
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
              bill.notes
            }
            placeholder="Optional"
            className="mt-2 w-full resize-none rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
          />
        </section>

        {/* SAVE */}

        <div className="grid grid-cols-2 gap-2">
          <Link
            href={`/house/${houseId}/recurring/${billId}`}
            className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-center text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </Link>

          <button
            type="submit"
            disabled={
              pending ||
              selectedMembers.length ===
                0
            }
            className="rounded-[14px] bg-[var(--accent)] py-3.5 text-sm font-semibold text-[#0b0d10] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
          >
            {pending
              ? "Saving..."
              : "Save changes"}
          </button>
        </div>
      </form>

      {/* BILL CONTROLS */}

      <section className="mt-10 border-t border-[var(--border)] pt-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          Bill controls
        </p>

        <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
          These actions do not affect expenses already created from this bill.
        </p>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={controlBusy}
            onClick={
              handleToggle
            }
            className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] py-3.5 text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {bill.isActive
              ? "Pause recurring bill"
              : "Resume recurring bill"}
          </button>

          <button
            type="button"
            disabled={controlBusy}
            onClick={
              handleDelete
            }
            className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] py-3.5 text-sm font-semibold text-[var(--danger)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Delete recurring bill
          </button>

          {controlError && (
            <p
              role="alert"
              className="text-xs text-[var(--danger)]"
            >
              {controlError}
            </p>
          )}
        </div>
      </section>
    </div>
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
        className="w-20 rounded-[11px] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-right text-sm outline-none transition focus:border-[var(--accent)]"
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
      className={`rounded-[14px] border px-4 py-3 ${
        valid
          ? "border-[var(--accent)]/30 bg-[var(--accent-soft)]"
          : "border-[var(--warning)]/25 bg-[var(--warning-soft)]"
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <span
          className={`text-xs ${
            valid
              ? "text-[var(--accent)]"
              : "text-[var(--warning)]"
          }`}
        >
          {label}
        </span>

        <span
          className={`text-sm font-semibold ${
            valid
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