/*
 * Pure conversion helpers (server + client). All money math here is
 * in integer cents of the BASE currency so splits always sum exactly.
 */

export function toCents(
  amount: number | string
) {
  return Math.round(
    Number(amount) * 100
  );
}

// base amount = round(original * rate, 2), in cents.
export function convertToBaseCents(
  originalAmount: number | string,
  fxRate: number | string
) {
  return Math.round(
    Number(originalAmount) *
      Number(fxRate) *
      100
  );
}

/*
 * Split `totalCents` across `weights` proportionally using the
 * largest-remainder method, so the parts always sum to exactly
 * `totalCents`. Zero weights get 0 (a tiny converted item may
 * legitimately be 0.00). If every weight is zero the result is all
 * zeros and the caller must reject the input.
 */
export function allocateCents(
  totalCents: number,
  weights: number[]
): number[] {
  const weightSum = weights.reduce(
    (sum, weight) => sum + weight,
    0
  );

  if (weightSum <= 0 || totalCents <= 0) {
    return weights.map(() => 0);
  }

  const exact = weights.map(
    (weight) =>
      (totalCents * weight) /
      weightSum
  );

  const floors = exact.map((value) =>
    Math.floor(value)
  );

  let remainder =
    totalCents -
    floors.reduce(
      (sum, value) => sum + value,
      0
    );

  const order = exact
    .map((value, index) => ({
      index,
      fraction: value - floors[index],
      weight: weights[index],
    }))
    .filter((entry) => entry.weight > 0)
    .sort(
      (a, b) =>
        b.fraction - a.fraction ||
        a.index - b.index
    );

  for (
    let i = 0;
    remainder > 0 && order.length > 0;
    i = (i + 1) % order.length
  ) {
    floors[order[i].index] += 1;
    remainder -= 1;
  }

  return floors;
}
