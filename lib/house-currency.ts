import type { SupabaseClient } from "@supabase/supabase-js";

import {
  DEFAULT_CURRENCY,
  isSupportedCurrency,
} from "@/lib/currency";

/*
 * Base currency of a house, for server actions that only need it to
 * word a message or audit entry. Falls back to the default so a
 * failed lookup never blocks the action itself.
 */
export async function getHouseCurrency(
  supabase: SupabaseClient,
  houseId: string
): Promise<string> {
  const { data } = await supabase
    .from("houses")
    .select("base_currency")
    .eq("id", houseId)
    .maybeSingle();

  return isSupportedCurrency(
    data?.base_currency
  )
    ? data.base_currency
    : DEFAULT_CURRENCY;
}
