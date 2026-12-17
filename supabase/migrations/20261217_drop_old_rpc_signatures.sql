-- ------------------------------------------------------------
-- DROP OLD RPC SIGNATURES (follow-up to 20261212_multi_currency)
--
-- 20261212 added new overloads of replace_expense_structure
-- (+ p_original_currency, p_original_amount, p_fx_rate) and
-- replace_recurring_bill_structure (+ p_currency) and kept the
-- old ones so the previously deployed app kept working during the
-- transition. The app now only calls the new overloads, so the old
-- ones can go.
--
-- ORDER MATTERS: apply this only AFTER the multi-currency app
-- version is deployed in that environment. Until then the old app
-- still calls the old signatures.
--
-- Only the exact old signatures are dropped; the new overloads
-- (17 and 12 args) are untouched.
-- ------------------------------------------------------------

-- Old: 14 args (no p_original_currency / p_original_amount / p_fx_rate)
drop function if exists public.replace_expense_structure(
  uuid, uuid, text, numeric, text, uuid, boolean, numeric,
  date, text, text, text, jsonb, jsonb
);

-- Old: 11 args (no p_currency)
drop function if exists public.replace_recurring_bill_structure(
  uuid, uuid, text, text, numeric, uuid, text, date, text, text, jsonb
);

-- Verify (expect exactly one row per function, with 17 and 12 args):
--   select p.proname, p.pronargs, pg_get_function_identity_arguments(p.oid)
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public'
--     and p.proname in ('replace_expense_structure','replace_recurring_bill_structure');
