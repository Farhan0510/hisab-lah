-- ============================================================
-- MULTI-CURRENCY
--
-- Design: `amount` stays the BASE-currency amount everywhere it
-- exists today (expenses, splits, settlements), so balances,
-- insights and RLS are untouched. Sidecar columns record what the
-- user actually entered:
--
--   expenses.original_currency   currency the expense was entered in
--   expenses.original_amount     amount in that currency
--   expenses.fx_rate             1 original unit = fx_rate base units
--   expenses.amount              base amount = round(original * rate, 2)
--
-- Existing data is backfilled as MYR / rate 1 / original = amount,
-- so no balance changes. Old expenses are never re-rated.
--
-- There is NO currency enum: the DB only checks the format
-- ^[A-Z]{3}$. The app's list (lib/currency.ts) is the allowlist, so
-- adding a currency needs no migration.
--
-- Backward compatible with the current app: all new columns have
-- defaults, and a BEFORE INSERT trigger fills original_amount when
-- an old client omits it. Apply this BEFORE deploying the app.
--
-- Idempotent: safe to re-run.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- HOUSES: base currency
-- ------------------------------------------------------------

alter table public.houses
add column if not exists base_currency text not null default 'MYR';

alter table public.houses
drop constraint if exists houses_base_currency_format;

alter table public.houses
add constraint houses_base_currency_format
check (base_currency ~ '^[A-Z]{3}$');


-- ------------------------------------------------------------
-- EXPENSES: original currency / amount / rate
-- ------------------------------------------------------------

alter table public.expenses
add column if not exists original_currency text not null default 'MYR';

alter table public.expenses
add column if not exists original_amount numeric(12,2);

alter table public.expenses
add column if not exists fx_rate numeric(18,8) not null default 1;

-- Must exist before the NOT NULL below so old clients that omit
-- original_amount keep working (BEFORE triggers run before the
-- NOT NULL check). Named so it sorts before the validation trigger.
create or replace function public.expense_fill_original_amount()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.original_amount is null then
    new.original_amount := new.amount;
  end if;

  -- Old clients (before the app deploy) change `amount` without
  -- knowing about original_amount. For rate-1 rows keep them in
  -- sync so the integrity trigger below does not reject the edit.
  if tg_op = 'UPDATE'
     and new.fx_rate = 1
     and new.amount is distinct from old.amount
     and new.original_amount is not distinct from old.original_amount
     and new.original_currency is not distinct from old.original_currency
     and new.fx_rate is not distinct from old.fx_rate then
    new.original_amount := new.amount;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_00_expense_fill_original_amount
on public.expenses;

create trigger trg_00_expense_fill_original_amount
before insert or update on public.expenses
for each row
execute function public.expense_fill_original_amount();

-- Backfill: every existing expense is MYR at rate 1.
update public.expenses
set original_amount = amount
where original_amount is null;

alter table public.expenses
alter column original_amount set not null;

alter table public.expenses
drop constraint if exists expenses_original_currency_format;

alter table public.expenses
add constraint expenses_original_currency_format
check (original_currency ~ '^[A-Z]{3}$');

alter table public.expenses
drop constraint if exists expenses_original_amount_check;

alter table public.expenses
add constraint expenses_original_amount_check
check (original_amount > 0);

alter table public.expenses
drop constraint if exists expenses_fx_rate_check;

alter table public.expenses
add constraint expenses_fx_rate_check
check (fx_rate > 0);


-- ------------------------------------------------------------
-- EXPENSE ITEMS: original line total (amount stays base)
-- Nullable: readers fall back to total_amount when null.
-- ------------------------------------------------------------

alter table public.expense_items
add column if not exists original_total_amount numeric(12,2);

update public.expense_items
set original_total_amount = total_amount
where original_total_amount is null;

alter table public.expense_items
drop constraint if exists expense_items_original_total_check;

alter table public.expense_items
add constraint expense_items_original_total_check
check (
  original_total_amount is null
  or original_total_amount >= 0
);


-- ------------------------------------------------------------
-- RECURRING BILLS: bill currency. `amount` is now "in `currency`"
-- (equal to base for every existing row). The rate is fixed per
-- occurrence when the expense is generated, not stored here.
-- ------------------------------------------------------------

alter table public.recurring_bills
add column if not exists currency text not null default 'MYR';

alter table public.recurring_bills
drop constraint if exists recurring_bills_currency_format;

alter table public.recurring_bills
add constraint recurring_bills_currency_format
check (currency ~ '^[A-Z]{3}$');


-- ------------------------------------------------------------
-- GROCERY RUNS: run currency; grocery_items.amount is in this
-- currency. fx_rate is captured when the run is completed.
-- ------------------------------------------------------------

alter table public.grocery_runs
add column if not exists currency text not null default 'MYR';

alter table public.grocery_runs
add column if not exists fx_rate numeric(18,8);

alter table public.grocery_runs
drop constraint if exists grocery_runs_currency_format;

alter table public.grocery_runs
add constraint grocery_runs_currency_format
check (currency ~ '^[A-Z]{3}$');

alter table public.grocery_runs
drop constraint if exists grocery_runs_fx_rate_check;

alter table public.grocery_runs
add constraint grocery_runs_fx_rate_check
check (fx_rate is null or fx_rate > 0);


-- ------------------------------------------------------------
-- EXPENSE INTEGRITY: currency / rate consistency
-- (extends validate_expense_house_integrity)
-- ------------------------------------------------------------

create or replace function public.validate_expense_house_integrity()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_base_currency text;
begin

  if not public.house_member_belongs_to_house(
    new.paid_by,
    new.house_id
  ) then
    raise exception
      'Expense payer must belong to the same house.';
  end if;

  if tg_op = 'UPDATE'
     and new.house_id is distinct from old.house_id then
    raise exception
      'Expense cannot be moved to another house.';
  end if;

  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by then
    raise exception
      'Expense creator cannot be changed.';
  end if;

  select h.base_currency
  into v_base_currency
  from public.houses h
  where h.id = new.house_id;

  if new.original_currency = v_base_currency then

    if new.fx_rate <> 1
       or new.original_amount <> new.amount then
      raise exception
        'An expense in the house base currency must use rate 1 and the same amount.';
    end if;

  else

    -- base amount must be the original converted at the stored
    -- rate, to the cent (+/- 0.01 for rounding).
    if abs(
      round(new.original_amount * new.fx_rate, 2)
      - new.amount
    ) > 0.01 then
      raise exception
        'Expense base amount does not match original amount x exchange rate.';
    end if;

  end if;

  return new;
end;
$function$;


-- ------------------------------------------------------------
-- BASE CURRENCY LOCK
--
-- The base currency can only change while the house has no
-- expenses, settlements, recurring bills or grocery runs.
-- Enforced here, not just in the UI. Only the owner can update
-- houses at all (existing RLS policy).
-- ------------------------------------------------------------

create or replace function public.validate_house_base_currency_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin

  if new.base_currency is distinct from old.base_currency then

    if exists (
         select 1 from public.expenses
         where house_id = old.id
       )
       or exists (
         select 1 from public.settlements
         where house_id = old.id
       )
       or exists (
         select 1 from public.recurring_bills
         where house_id = old.id
       )
       or exists (
         select 1 from public.grocery_runs
         where house_id = old.id
       ) then
      raise exception
        'The base currency cannot be changed once the house has expenses, payments, recurring bills or grocery runs.';
    end if;

  end if;

  return new;
end;
$function$;

drop trigger if exists trg_validate_house_base_currency_change
on public.houses;

create trigger trg_validate_house_base_currency_change
before update on public.houses
for each row
execute function public.validate_house_base_currency_change();


-- ------------------------------------------------------------
-- RPC: replace_expense_structure (new signature)
-- Adds the original currency / amount / rate. p_amount, the split
-- rows and the item rows' amount_owed / total_amount are BASE
-- values; item rows may carry original_total_amount.
-- The old signature is intentionally KEPT for now so the currently
-- deployed app keeps working between this migration and the deploy
-- (PostgREST picks the overload by the named params it is sent).
-- Drop the old signatures in a follow-up migration after deploy.
-- ------------------------------------------------------------

create or replace function public.replace_expense_structure(
  p_expense_id uuid,
  p_house_id uuid,
  p_title text,
  p_amount numeric,
  p_category text,
  p_paid_by uuid,
  p_is_itemized boolean,
  p_itemized_adjustment numeric,
  p_expense_date date,
  p_notes text,
  p_receipt_url text,
  p_balance_group text,
  p_split_rows jsonb,
  p_item_rows jsonb,
  p_original_currency text,
  p_original_amount numeric,
  p_fx_rate numeric
)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_item jsonb;
  v_split jsonb;
  v_created_item_id uuid;
begin

  if p_balance_group not in ('big_bill', 'daily') then
    raise exception 'Invalid expense balance group.';
  end if;

  if p_original_currency is null
     or p_original_currency !~ '^[A-Z]{3}$' then
    raise exception 'Invalid expense currency.';
  end if;

  if p_fx_rate is null or p_fx_rate <= 0 then
    raise exception 'Exchange rate must be greater than zero.';
  end if;

  if p_original_amount is null or p_original_amount <= 0 then
    raise exception 'Original amount must be greater than zero.';
  end if;

  if p_itemized_adjustment is null then
    p_itemized_adjustment := 0;
  end if;

  if p_itemized_adjustment < -1 or p_itemized_adjustment > 1 then
    raise exception 'Invalid itemized adjustment.';
  end if;

  if not p_is_itemized and p_itemized_adjustment <> 0 then
    raise exception
      'Normal expenses cannot have an itemized adjustment.';
  end if;

  update public.expenses
  set
    title = p_title,
    amount = p_amount,
    original_currency = p_original_currency,
    original_amount = p_original_amount,
    fx_rate = p_fx_rate,
    category = p_category,
    paid_by = p_paid_by,
    split_method = 'exact',
    is_itemized = p_is_itemized,
    itemized_adjustment =
      case when p_is_itemized then p_itemized_adjustment else 0 end,
    expense_date = p_expense_date,
    notes = p_notes,
    receipt_url = p_receipt_url,
    balance_group = p_balance_group
  where id = p_expense_id
    and house_id = p_house_id;

  if not found then
    raise exception 'Expense could not be updated.';
  end if;

  delete from public.expense_splits
  where expense_id = p_expense_id;

  for v_split in
    select * from jsonb_array_elements(coalesce(p_split_rows, '[]'::jsonb))
  loop
    insert into public.expense_splits (expense_id, member_id, amount_owed)
    values (
      p_expense_id,
      (v_split->>'member_id')::uuid,
      (v_split->>'amount_owed')::numeric
    );
  end loop;

  delete from public.expense_items
  where expense_id = p_expense_id;

  if p_is_itemized then

    for v_item in
      select * from jsonb_array_elements(coalesce(p_item_rows, '[]'::jsonb))
    loop

      insert into public.expense_items (
        expense_id, name, quantity, total_amount,
        original_total_amount, sort_order
      )
      values (
        p_expense_id,
        v_item->>'name',
        (v_item->>'quantity')::numeric,
        (v_item->>'total_amount')::numeric,
        coalesce(
          (v_item->>'original_total_amount')::numeric,
          (v_item->>'total_amount')::numeric
        ),
        (v_item->>'sort_order')::integer
      )
      returning id into v_created_item_id;

      for v_split in
        select * from jsonb_array_elements(coalesce(v_item->'splits', '[]'::jsonb))
      loop
        insert into public.expense_item_splits (item_id, member_id, amount_owed)
        values (
          v_created_item_id,
          (v_split->>'member_id')::uuid,
          (v_split->>'amount_owed')::numeric
        );
      end loop;

    end loop;
  end if;

end;
$function$;

revoke all on function public.replace_expense_structure(
  uuid, uuid, text, numeric, text, uuid, boolean, numeric,
  date, text, text, text, jsonb, jsonb, text, numeric, numeric
) from public, anon, authenticated, service_role;

grant execute on function public.replace_expense_structure(
  uuid, uuid, text, numeric, text, uuid, boolean, numeric,
  date, text, text, text, jsonb, jsonb, text, numeric, numeric
) to authenticated, service_role;


-- ------------------------------------------------------------
-- RPC: replace_recurring_bill_structure (new signature, adds
-- p_currency). Old signature kept until after the app deploy.
-- ------------------------------------------------------------

create or replace function public.replace_recurring_bill_structure(
  p_bill_id uuid,
  p_house_id uuid,
  p_title text,
  p_category text,
  p_amount numeric,
  p_paid_by uuid,
  p_frequency text,
  p_next_due_date date,
  p_notes text,
  p_split_method text,
  p_split_rows jsonb,
  p_currency text
)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  split_row jsonb;
begin

  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Invalid recurring bill currency.';
  end if;

  update public.recurring_bills
  set
    title = p_title,
    category = p_category,
    amount = p_amount,
    currency = p_currency,
    paid_by = p_paid_by,
    frequency = p_frequency,
    next_due_date = p_next_due_date,
    notes = p_notes,
    split_method = p_split_method
  where id = p_bill_id
    and house_id = p_house_id;

  if not found then
    raise exception 'Recurring bill not found or update not allowed';
  end if;

  delete from public.recurring_bill_splits
  where recurring_bill_id = p_bill_id;

  for split_row in
    select value from jsonb_array_elements(p_split_rows)
  loop
    insert into public.recurring_bill_splits (
      recurring_bill_id, member_id, split_value
    )
    values (
      p_bill_id,
      (split_row->>'member_id')::uuid,
      case
        when split_row->>'split_value' is null then null
        else (split_row->>'split_value')::numeric
      end
    );
  end loop;
end;
$function$;

revoke all on function public.replace_recurring_bill_structure(
  uuid, uuid, text, text, numeric, uuid, text, date, text, text, jsonb, text
) from public, anon, authenticated, service_role;

grant execute on function public.replace_recurring_bill_structure(
  uuid, uuid, text, text, numeric, uuid, text, date, text, text, jsonb, text
) to authenticated, service_role;


-- ------------------------------------------------------------
-- RATE LIMIT: exchange-rate lookups
-- ------------------------------------------------------------

insert into public.rate_limit_rules
  (bucket, scope, max_hits, window_seconds)
values
  ('fx_rate', 'user', 60, 3600)
on conflict (bucket, scope, window_seconds) do nothing;

commit;
