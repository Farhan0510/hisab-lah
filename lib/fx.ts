import { isSupportedCurrency } from "@/lib/currency";

/*
 * Server-side exchange rates from open.er-api.com (free, supports
 * BDT). One USD-based table is fetched and cached by Next's data
 * cache for ~12h; any pair is derived from it, so the cache is not
 * keyed per pair. Called only from the server, so no CSP change.
 *
 * Attribution is required by the provider's terms; the UI shows
 * "Rates by Exchange Rate API" next to auto-filled rates.
 */

const RATES_URL =
  "https://open.er-api.com/v6/latest/USD";

const REVALIDATE_SECONDS =
  12 * 60 * 60;

export type FxRateResult =
  | {
      ok: true;
      rate: number;
      asOf: string | null;
    }
  | {
      ok: false;
      error: string;
    };

type RatesPayload = {
  result?: string;
  time_last_update_utc?: string;
  rates?: Record<string, number>;
};

export async function getFxRate(
  from: string,
  to: string
): Promise<FxRateResult> {
  if (
    !isSupportedCurrency(from) ||
    !isSupportedCurrency(to)
  ) {
    return {
      ok: false,
      error: "Unsupported currency.",
    };
  }

  if (from === to) {
    return {
      ok: true,
      rate: 1,
      asOf: null,
    };
  }

  try {
    const response = await fetch(
      RATES_URL,
      {
        next: {
          revalidate:
            REVALIDATE_SECONDS,
        },
        signal:
          AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      return {
        ok: false,
        error:
          "Exchange rate service is unavailable.",
      };
    }

    const payload =
      (await response.json()) as RatesPayload;

    const fromRate = Number(
      payload.rates?.[from]
    );

    const toRate = Number(
      payload.rates?.[to]
    );

    if (
      payload.result !== "success" ||
      !(fromRate > 0) ||
      !(toRate > 0)
    ) {
      return {
        ok: false,
        error:
          "Exchange rate service returned no rate.",
      };
    }

    // 1 `from` = (toRate / fromRate) `to`.
    const rate =
      Math.round(
        (toRate / fromRate) * 1e8
      ) / 1e8;

    if (!(rate > 0)) {
      return {
        ok: false,
        error:
          "Exchange rate service returned no rate.",
      };
    }

    return {
      ok: true,
      rate,
      asOf:
        payload.time_last_update_utc ??
        null,
    };
  } catch {
    return {
      ok: false,
      error:
        "Exchange rate service is unavailable.",
    };
  }
}
