import {
  isSupportedCurrency,
} from "@/lib/currency";
import {
  allocateCents,
  convertToBaseCents,
} from "@/lib/fx-convert";

/*
 * Server-side currency handling shared by the expense create and edit
 * actions. All validation in the actions runs in the ENTERED currency
 * (original cents); this module then converts the validated result to
 * the house base currency in one place:
 *
 *   base total  = round(original total * rate, 2)
 *   member split = largest-remainder share of the base total, weighted
 *                  by the original split, so splits sum exactly
 *   item totals  = largest-remainder share of (base total - base
 *                  adjustment), weighted by original item totals
 *   item splits  = largest-remainder share of the item's base total
 *
 * Same-currency expenses skip conversion entirely (rate 1, values
 * unchanged), so MYR houses behave exactly as before. A 0.00 item
 * share is allowed; a total that converts to 0.00 is rejected.
 */

export const MAX_FX_RATE = 1_000_000;

export type CurrencyInput =
  | {
      ok: true;
      currency: string;
      fxRate: number;
    }
  | {
      ok: false;
      error: string;
    };

export function parseExpenseCurrency(
  formData: FormData,
  baseCurrency: string,
  fields: {
    currency?: string;
    fxRate?: string;
  } = {}
): CurrencyInput {
  const requested =
    String(
      formData.get(
        fields.currency ?? "currency"
      ) || baseCurrency
    )
      .trim()
      .toUpperCase();

  if (!isSupportedCurrency(requested)) {
    return {
      ok: false,
      error:
        "Please choose a supported currency.",
    };
  }

  if (requested === baseCurrency) {
    return {
      ok: true,
      currency: requested,
      fxRate: 1,
    };
  }

  const rawRate = Number(
    formData.get(
      fields.fxRate ?? "fxRate"
    )
  );

  if (
    !Number.isFinite(rawRate) ||
    rawRate <= 0 ||
    rawRate > MAX_FX_RATE
  ) {
    return {
      ok: false,
      error: `Enter an exchange rate from ${requested} to ${baseCurrency}.`,
    };
  }

  const fxRate =
    Math.round(rawRate * 1e8) / 1e8;

  if (!(fxRate > 0)) {
    return {
      ok: false,
      error: `Enter an exchange rate from ${requested} to ${baseCurrency}.`,
    };
  }

  return {
    ok: true,
    currency: requested,
    fxRate,
  };
}

export type ConvertItem = {
  totalCents: number;
  splitCents: Record<string, number>;
};

export type ConvertInput = {
  foreign: boolean;
  fxRate: number;
  totalCents: number;
  adjustmentCents: number;
  memberIds: string[];
  splitCents: Record<string, number>;
  items: ConvertItem[];
};

export type ConvertResult =
  | {
      ok: true;
      baseTotalCents: number;
      baseSplitCents: Record<string, number>;
      baseItems: ConvertItem[];
    }
  | {
      ok: false;
      error: string;
    };

export function convertExpenseToBase(
  input: ConvertInput
): ConvertResult {
  if (!input.foreign) {
    return {
      ok: true,
      baseTotalCents: input.totalCents,
      baseSplitCents: input.splitCents,
      baseItems: input.items,
    };
  }

  const baseTotalCents =
    convertToBaseCents(
      input.totalCents / 100,
      input.fxRate
    );

  if (baseTotalCents <= 0) {
    return {
      ok: false,
      error:
        "This amount is too small: it converts to 0.00 in the house currency.",
    };
  }

  const shares = allocateCents(
    baseTotalCents,
    input.memberIds.map(
      (memberId) =>
        input.splitCents[memberId] || 0
    )
  );

  const baseSplitCents: Record<
    string,
    number
  > = {};

  input.memberIds.forEach(
    (memberId, index) => {
      baseSplitCents[memberId] =
        shares[index];
    }
  );

  const sharesSum = shares.reduce(
    (sum, value) => sum + value,
    0
  );

  if (sharesSum !== baseTotalCents) {
    return {
      ok: false,
      error:
        "Could not convert the split to the house currency.",
    };
  }

  let baseItems: ConvertItem[] = [];

  if (input.items.length > 0) {
    const baseAdjustment =
      Math.sign(input.adjustmentCents) *
      convertToBaseCents(
        Math.abs(
          input.adjustmentCents
        ) / 100,
        input.fxRate
      );

    const itemTotals = allocateCents(
      Math.max(
        0,
        baseTotalCents -
          baseAdjustment
      ),
      input.items.map(
        (item) => item.totalCents
      )
    );

    baseItems = input.items.map(
      (item, index) => {
        const memberIds =
          Object.keys(
            item.splitCents
          );

        const itemShares =
          allocateCents(
            itemTotals[index],
            memberIds.map(
              (memberId) =>
                item.splitCents[
                  memberId
                ]
            )
          );

        const splitCents: Record<
          string,
          number
        > = {};

        memberIds.forEach(
          (memberId, i) => {
            splitCents[memberId] =
              itemShares[i];
          }
        );

        return {
          totalCents:
            itemTotals[index],
          splitCents,
        };
      }
    );
  }

  return {
    ok: true,
    baseTotalCents,
    baseSplitCents,
    baseItems,
  };
}

/*
 * Currency of a recurring bill. Bills keep their own currency; the
 * exchange rate is fixed per occurrence when an expense is created
 * from the bill, so no rate is stored here.
 */
export function parseBillCurrency(
  formData: FormData,
  fallback: string
):
  | { ok: true; currency: string }
  | { ok: false; error: string } {
  const requested = String(
    formData.get("currency") ||
      fallback
  )
    .trim()
    .toUpperCase();

  if (!isSupportedCurrency(requested)) {
    return {
      ok: false,
      error:
        "Please choose a supported currency.",
    };
  }

  return {
    ok: true,
    currency: requested,
  };
}
