/*
 * Browser helper for /api/fx-rate. Never throws: on any failure it
 * returns { ok: false } and the form requires a manual rate.
 */

export type FxLookup =
  | { ok: true; rate: number; asOf: string | null }
  | { ok: false; error: string };

export async function fetchFxRate(
  from: string,
  to: string
): Promise<FxLookup> {
  if (from === to) {
    return { ok: true, rate: 1, asOf: null };
  }

  try {
    const response = await fetch(
      `/api/fx-rate?from=${encodeURIComponent(
        from
      )}&to=${encodeURIComponent(to)}`,
      { cache: "no-store" }
    );

    const body = await response
      .json()
      .catch(() => null);

    if (
      !response.ok ||
      !(Number(body?.rate) > 0)
    ) {
      return {
        ok: false,
        error:
          body?.error ||
          "Could not fetch an exchange rate. Enter one manually.",
      };
    }

    return {
      ok: true,
      rate: Number(body.rate),
      asOf: body.asOf ?? null,
    };
  } catch {
    return {
      ok: false,
      error:
        "Could not fetch an exchange rate. Enter one manually.",
    };
  }
}
