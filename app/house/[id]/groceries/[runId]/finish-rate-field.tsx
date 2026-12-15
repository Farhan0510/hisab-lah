"use client";

import { useState } from "react";

import CurrencyRateField from "../../currency-rate-field";

/*
 * Exchange rate for completing a grocery run in a non-house
 * currency. The run's currency is fixed; the rate is auto-filled
 * and can be overridden before the expense is created.
 */
export default function FinishRateField({
  baseCurrency,
  runCurrency,
  total,
}: {
  baseCurrency: string;
  runCurrency: string;
  total: number;
}) {
  const [rate, setRate] =
    useState("");

  return (
    <div className="mt-4">
      <CurrencyRateField
        lockCurrency
        baseCurrency={baseCurrency}
        currency={runCurrency}
        onCurrencyChange={() => {}}
        rate={rate}
        onRateChange={setRate}
        amount={total}
      />
    </div>
  );
}
