-- Performance indexes for the common house-scoped reads.
--
-- audit_logs        Activity page: where house_id = ? order by created_at desc limit 100
-- expense_comments  Expense detail: where expense_id = ? and house_id = ? order by created_at
-- recurring_bills   Home / recurring pages: where house_id = ? [and is_active] order by next_due_date
-- expenses          Home / expenses list: where house_id = ? order by expense_date desc, created_at desc
--                   (expenses_house_id_idx stays; this one also serves the sort)
--
-- Idempotent. Plain CREATE INDEX takes a short write lock on each table; the
-- tables are small. For a large production table, run each statement on its
-- own with CREATE INDEX CONCURRENTLY instead (not inside a transaction).

create index if not exists audit_logs_house_created_idx
  on public.audit_logs using btree (house_id, created_at desc);

create index if not exists expense_comments_expense_created_idx
  on public.expense_comments using btree (expense_id, created_at);

create index if not exists recurring_bills_house_due_idx
  on public.recurring_bills using btree (house_id, next_due_date);

create index if not exists expenses_house_date_created_idx
  on public.expenses using btree (house_id, expense_date desc, created_at desc);
