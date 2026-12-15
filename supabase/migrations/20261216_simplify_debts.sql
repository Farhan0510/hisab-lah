-- ------------------------------------------------------------
-- DIRECT DEBTS BY DEFAULT
--
-- houses.simplify_debts = false  -> "Who owes who" shows direct
--   pairwise debts (X owes Y only for what Y paid for X, net of
--   confirmed payments between X and Y).
-- houses.simplify_debts = true   -> the previous behaviour: debts
--   are simplified across the whole house.
--
-- Existing houses get false (direct). Only the house owner can
-- update houses (existing RLS), so only the owner can toggle it.
-- Per-person net totals are identical in both modes.
-- ------------------------------------------------------------

alter table public.houses
  add column if not exists simplify_debts boolean not null default false;
