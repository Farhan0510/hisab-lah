/*
 * Supported currencies. To add one, append an entry to CURRENCIES;
 * nothing else (including the database) needs to change.
 *
 * Formatting is hand-rolled on purpose instead of Intl.NumberFormat:
 * ICU output differs between Node and browsers (spacing, digits,
 * grouping), which would cause hydration mismatches. This always
 * produces Latin digits and the same grouping on server and client.
 */

export type CurrencyGrouping =
  | "western" // 1,234,567.89
  | "indian"; // 12,34,567.89 (lakh / crore)

export type CurrencyConfig = {
  code: string;
  symbol: string;
  name: string;
  grouping: CurrencyGrouping;
};

export const CURRENCIES = [
  {
    code: "MYR",
    symbol: "RM",
    name: "Malaysian Ringgit",
    grouping: "western",
  },
  {
    code: "BDT",
    symbol: "৳",
    name: "Bangladeshi Taka",
    grouping: "indian",
  },
  {
    code: "INR",
    symbol: "₹",
    name: "Indian Rupee",
    grouping: "indian",
  },
] as const satisfies readonly CurrencyConfig[];

export type CurrencyCode =
  (typeof CURRENCIES)[number]["code"];

export const DEFAULT_CURRENCY: CurrencyCode =
  "MYR";

export const CURRENCY_CODES: string[] =
  CURRENCIES.map(
    (currency) => currency.code
  );

export function isSupportedCurrency(
  code: unknown
): code is CurrencyCode {
  return (
    typeof code === "string" &&
    CURRENCY_CODES.includes(code)
  );
}

// Unknown or missing codes fall back to the default so a bad
// value can never break rendering.
export function getCurrency(
  code?: string | null
): CurrencyConfig {
  return (
    CURRENCIES.find(
      (currency) =>
        currency.code === code
    ) ??
    CURRENCIES.find(
      (currency) =>
        currency.code ===
        DEFAULT_CURRENCY
    )!
  );
}

export function currencySymbol(
  code?: string | null
) {
  return getCurrency(code).symbol;
}

function groupDigits(
  digits: string,
  grouping: CurrencyGrouping
) {
  if (digits.length <= 3) {
    return digits;
  }

  if (grouping === "western") {
    return digits.replace(
      /\B(?=(\d{3})+(?!\d))/g,
      ","
    );
  }

  // Indian: last three digits, then groups of two.
  const lastThree =
    digits.slice(-3);

  const rest = digits
    .slice(0, -3)
    .replace(
      /\B(?=(\d{2})+(?!\d))/g,
      ","
    );

  return `${rest},${lastThree}`;
}

/*
 * The number only, no symbol: "1,234.56" / "1,23,456.78".
 * Always two decimals, always Latin digits, no sign.
 */
export function formatAmount(
  amount: number | string | null | undefined,
  currency?: string | null
) {
  const numeric = Number(amount);

  const cents = Math.round(
    Math.abs(
      Number.isFinite(numeric)
        ? numeric
        : 0
    ) * 100
  );

  const whole = String(
    Math.floor(cents / 100)
  );

  const fraction = String(
    cents % 100
  ).padStart(2, "0");

  return `${groupDigits(
    whole,
    getCurrency(currency).grouping
  )}.${fraction}`;
}

/*
 * "RM 1,234.56", "-₹ 1,23,456.78". The sign goes before the
 * symbol, matching the existing "-RM 12.50" balance style.
 * `absolute` drops the sign for call sites that show direction
 * in words ("You owe ...").
 */
export function formatMoney(
  amount: number | string | null | undefined,
  currency?: string | null,
  options: { absolute?: boolean } = {}
) {
  const numeric = Number(amount);

  const body = `${currencySymbol(
    currency
  )} ${formatAmount(numeric, currency)}`;

  const negative =
    !options.absolute &&
    Number.isFinite(numeric) &&
    Math.round(numeric * 100) < 0;

  return negative ? `-${body}` : body;
}
