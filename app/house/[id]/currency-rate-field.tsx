"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  CURRENCIES,
  currencySymbol,
  formatMoney,
} from "@/lib/currency";
import { fetchFxRate } from "@/lib/fx-client";
import { convertToBaseCents } from "@/lib/fx-convert";

/*
 * Currency picker + exchange-rate field for an amount entered in a
 * non-base currency. Posts `currency` and (when foreign) `fxRate`.
 *
 * The rate is auto-filled from /api/fx-rate and can be overridden.
 * If the lookup fails the field stays empty and is required.
 * When `initial` matches the selected currency (editing an existing
 * expense) the STORED rate is used and nothing is fetched, so an
 * old expense is never re-rated by opening it.
 */

type Status =
  | "idle"
  | "loading"
  | "auto"
  | "manual"
  | "error";

export default function CurrencyRateField({
  baseCurrency,
  currency,
  onCurrencyChange,
  rate,
  onRateChange,
  amount,
  initial,
  currencyFieldName = "currency",
  rateFieldName = "fxRate",
  label = "Currency",
  lockCurrency = false,
}: {
  baseCurrency: string;
  currency: string;
  onCurrencyChange: (value: string) => void;
  rate: string;
  onRateChange: (value: string) => void;
  // Amount in the entered currency, for the converted preview.
  amount: number;
  initial?: {
    currency: string;
    rate: string;
  };
  currencyFieldName?: string;
  rateFieldName?: string;
  label?: string;
  // Currency is fixed (e.g. a grocery run): no picker, only the rate.
  lockCurrency?: boolean;
}) {
  const foreign =
    currency !== baseCurrency;

  const [status, setStatus] =
    useState<Status>(
      foreign &&
        initial &&
        initial.currency === currency
        ? "manual"
        : "idle"
    );

  const [message, setMessage] =
    useState<string | null>(null);

  const [asOf, setAsOf] =
    useState<string | null>(null);

  const requestId = useRef(0);

  const load = useCallback(
    async (from: string) => {
      const id = ++requestId.current;

      setStatus("loading");
      setMessage(null);

      const result = await fetchFxRate(
        from,
        baseCurrency
      );

      if (id !== requestId.current) {
        return;
      }

      if (result.ok) {
        onRateChange(String(result.rate));
        setAsOf(result.asOf);
        setStatus("auto");
      } else {
        onRateChange("");
        setMessage(result.error);
        setStatus("error");
      }
    },
    [baseCurrency, onRateChange]
  );

  // Runs when the user switches currency.
  const previous = useRef(currency);

  useEffect(() => {
    if (previous.current === currency) {
      return;
    }

    previous.current = currency;

    if (currency === baseCurrency) {
      requestId.current++;
      onRateChange("");
      setStatus("idle");
      setMessage(null);
      return;
    }

    if (
      initial &&
      initial.currency === currency
    ) {
      requestId.current++;
      onRateChange(initial.rate);
      setStatus("manual");
      setMessage(null);
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(currency);
  }, [
    currency,
    baseCurrency,
    initial,
    load,
    onRateChange,
  ]);

  // First render with a foreign currency and no stored rate
  // (e.g. a duplicated expense): fetch a fresh rate once.
  const didInitialLoad = useRef(false);

  useEffect(() => {
    if (didInitialLoad.current) {
      return;
    }

    didInitialLoad.current = true;

    if (
      foreign &&
      !rate &&
      !(
        initial &&
        initial.currency === currency
      )
    ) {
      void load(currency);
    }
  }, [foreign, rate, initial, currency, load]);

  const numericRate = Number(rate);

  const baseCents =
    foreign &&
    amount > 0 &&
    numericRate > 0
      ? convertToBaseCents(
          amount,
          numericRate
        )
      : null;

  return (
    <div className="space-y-3">
      {lockCurrency ? (
        <input
          type="hidden"
          name={currencyFieldName}
          value={currency}
        />
      ) : (
      <div>
        <label
          htmlFor={currencyFieldName}
          className="mb-2 block text-xs font-medium text-[var(--text-muted)]"
        >
          {label}
        </label>

        <select
          id={currencyFieldName}
          name={currencyFieldName}
          value={currency}
          onChange={(event) =>
            onCurrencyChange(
              event.target.value
            )
          }
          className="w-full rounded-[14px] border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
        >
          {CURRENCIES.map((item) => (
            <option
              key={item.code}
              value={item.code}
            >
              {item.symbol} {item.code}
              {item.code === baseCurrency
                ? " (house currency)"
                : ""}
            </option>
          ))}
        </select>
      </div>
      )}

      {foreign && (
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-raised)] p-3">
          <label
            htmlFor={rateFieldName}
            className="mb-2 block text-xs font-medium text-[var(--text-muted)]"
          >
            Exchange rate: 1 {currency} ={" "}
            {baseCurrency}
          </label>

          <div className="flex gap-2">
            <input
              id={rateFieldName}
              name={rateFieldName}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              required
              value={rate}
              placeholder={
                status === "loading"
                  ? "Fetching…"
                  : "Enter rate"
              }
              onChange={(event) => {
                requestId.current++;
                onRateChange(
                  event.target.value
                );
                setStatus("manual");
                setMessage(null);
              }}
              className="min-w-0 flex-1 rounded-[12px] border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
            />

            <button
              type="button"
              onClick={() =>
                void load(currency)
              }
              disabled={
                status === "loading"
              }
              className="shrink-0 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
            >
              {status === "loading"
                ? "…"
                : "Refresh"}
            </button>
          </div>

          {status === "auto" && (
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Auto-filled
              {asOf
                ? ` (${asOf.slice(0, 16)})`
                : ""}
              . You can change it. Rates by Exchange Rate API.
            </p>
          )}

          {status === "manual" && (
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              {initial &&
              initial.currency === currency
                ? "Rate saved with this expense. Past expenses are never re-rated."
                : "Manual rate."}
            </p>
          )}

          {status === "error" && (
            <p className="mt-2 text-[11px] text-[var(--warning)]">
              {message ||
                "Could not fetch a rate."}{" "}
              Enter the rate manually.
            </p>
          )}

          {baseCents !== null && (
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              {formatMoney(amount, currency)}{" "}
              ≈{" "}
              <span className="font-semibold">
                {formatMoney(
                  baseCents / 100,
                  baseCurrency
                )}
              </span>
              {baseCents <= 0 && (
                <span className="text-[var(--warning)]">
                  {" "}
                  — too small, converts to{" "}
                  {currencySymbol(
                    baseCurrency
                  )}{" "}
                  0.00
                </span>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
