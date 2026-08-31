-- ============================================================
-- Hisab Lah V2 hardening snapshot
-- Production database definitions captured on 2026-09-01
-- ============================================================

-- ============================================================
-- DELETE HOUSE COMPLETELY
-- ============================================================

create or replace function public.delete_house_completely(
  p_house_id uuid
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_owner_id uuid;
  v_deleted_count integer;
begin

  select created_by
  into v_owner_id
  from public.houses
  where id = p_house_id;

  if v_owner_id is null then
    raise exception 'House not found.';
  end if;

  if auth.uid() is null then
    raise exception 'Not authenticated.';
  end if;

  if v_owner_id <> auth.uid() then
    raise exception 'Only the house owner can delete this house.';
  end if;

  delete from public.expense_item_splits eis
  where eis.member_id in (
    select hm.id
    from public.house_members hm
    where hm.house_id = p_house_id
  );

  delete from public.expense_splits es
  where es.member_id in (
    select hm.id
    from public.house_members hm
    where hm.house_id = p_house_id
  );

  delete from public.grocery_item_members gim
  where gim.member_id in (
    select hm.id
    from public.house_members hm
    where hm.house_id = p_house_id
  );

  delete from public.grocery_run_members grm
  where grm.member_id in (
    select hm.id
    from public.house_members hm
    where hm.house_id = p_house_id
  );

  delete from public.recurring_bill_splits rbs
  where rbs.member_id in (
    select hm.id
    from public.house_members hm
    where hm.house_id = p_house_id
  );

  delete from public.settlements
  where house_id = p_house_id;

  delete from public.houses
  where id = p_house_id;

  get diagnostics
    v_deleted_count = row_count;

  if v_deleted_count <> 1 then
    raise exception 'House could not be deleted.';
  end if;

end;
$function$;

revoke all
on function public.delete_house_completely(uuid)
from public;

grant execute
on function public.delete_house_completely(uuid)
to authenticated;

-- ============================================================
-- REPLACE RECURRING BILL STRUCTURE
-- ============================================================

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
  p_split_rows jsonb
)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  split_row jsonb;
begin

  update public.recurring_bills
  set
    title = p_title,
    category = p_category,
    amount = p_amount,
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
    select value
    from jsonb_array_elements(p_split_rows)
  loop
    insert into public.recurring_bill_splits (
      recurring_bill_id,
      member_id,
      split_value
    )
    values (
      p_bill_id,
      (split_row->>'member_id')::uuid,
      case
        when split_row->>'split_value' is null
          then null
        else
          (split_row->>'split_value')::numeric
      end
    );
  end loop;
end;
$function$;

-- ============================================================
-- HOUSE MEMBER INDEXES
-- ============================================================

create index if not exists house_members_house_id_idx
on public.house_members using btree (house_id);

create unique index if not exists house_members_house_id_user_id_key
on public.house_members using btree (house_id, user_id);

create index if not exists house_members_user_id_idx
on public.house_members using btree (user_id);

create index if not exists house_members_house_id_idx
on public.house_members using btree (house_id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'house_members_house_id_user_id_key'
  ) then
    alter table public.house_members
    add constraint house_members_house_id_user_id_key
    unique (house_id, user_id);
  end if;
end $$;

create index if not exists house_members_user_id_idx
on public.house_members using btree (user_id);


-- ============================================================
-- HOUSE MEMBER / HOUSE HELPER
-- ============================================================

create or replace function public.house_member_belongs_to_house(
  p_member_id uuid,
  p_house_id uuid
)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.house_members hm
    where hm.id = p_member_id
      and hm.house_id = p_house_id
  );
$function$;


-- ============================================================
-- UPDATED_AT HELPER
-- ============================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;


-- ============================================================
-- EXPENSE HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_expense_house_integrity()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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

  return new;
end;
$function$;


-- ============================================================
-- EXPENSE SPLIT HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_expense_split_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select e.house_id
  into v_house_id
  from public.expenses e
  where e.id = new.expense_id;

  if v_house_id is null then
    raise exception
      'Expense does not exist.';
  end if;

  if not public.house_member_belongs_to_house(
    new.member_id,
    v_house_id
  ) then
    raise exception
      'Expense split member must belong to the same house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- EXPENSE ITEM SPLIT HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_expense_item_split_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select e.house_id
  into v_house_id
  from public.expense_items ei
  join public.expenses e
    on e.id = ei.expense_id
  where ei.id = new.item_id;

  if v_house_id is null then
    raise exception
      'Expense item does not exist.';
  end if;

  if not public.house_member_belongs_to_house(
    new.member_id,
    v_house_id
  ) then
    raise exception
      'Item split member must belong to the same house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- EXPENSE COMMENT HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_expense_comment_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select e.house_id
  into v_house_id
  from public.expenses e
  where e.id = new.expense_id;

  if v_house_id is null then
    raise exception
      'Expense does not exist.';
  end if;

  if new.house_id <> v_house_id then
    raise exception
      'Comment house does not match expense house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- GROCERY RUN MEMBER HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_grocery_run_member_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select gr.house_id
  into v_house_id
  from public.grocery_runs gr
  where gr.id = new.grocery_run_id;

  if v_house_id is null then
    raise exception
      'Grocery run does not exist.';
  end if;

  if not public.house_member_belongs_to_house(
    new.member_id,
    v_house_id
  ) then
    raise exception
      'Grocery participant must belong to the same house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- GROCERY ITEM MEMBER HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_grocery_item_member_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select gr.house_id
  into v_house_id
  from public.grocery_items gi
  join public.grocery_runs gr
    on gr.id = gi.grocery_run_id
  where gi.id = new.grocery_item_id;

  if v_house_id is null then
    raise exception
      'Grocery item does not exist.';
  end if;

  if not public.house_member_belongs_to_house(
    new.member_id,
    v_house_id
  ) then
    raise exception
      'Grocery item member must belong to the same house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- GROCERY RUN / EXPENSE HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_grocery_run_expense_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_expense_house_id uuid;
begin

  if new.expense_id is null then
    return new;
  end if;

  select e.house_id
  into v_expense_house_id
  from public.expenses e
  where e.id = new.expense_id;

  if v_expense_house_id is null then
    raise exception
      'Linked grocery expense does not exist.';
  end if;

  if new.house_id <> v_expense_house_id then
    raise exception
      'Grocery run and linked expense must belong to the same house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- SETTLEMENT HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_settlement_house_integrity()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin

  if not public.house_member_belongs_to_house(
    new.from_member,
    new.house_id
  ) then
    raise exception
      'Settlement sender must belong to the same house.';
  end if;

  if not public.house_member_belongs_to_house(
    new.to_member,
    new.house_id
  ) then
    raise exception
      'Settlement receiver must belong to the same house.';
  end if;

  if new.from_member = new.to_member then
    raise exception
      'Settlement sender and receiver cannot be the same member.';
  end if;

  if tg_op = 'UPDATE'
     and new.house_id is distinct from old.house_id then
    raise exception
      'Settlement cannot be moved to another house.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- SETTLEMENT CONFIRMATION / REJECTION INTEGRITY
-- ============================================================

create or replace function public.validate_settlement_confirmation_update()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_receiver_user_id uuid;
begin

  select hm.user_id
  into v_receiver_user_id
  from public.house_members hm
  where hm.id = old.to_member
    and hm.house_id = old.house_id;

  if v_receiver_user_id is null
     or v_receiver_user_id <> auth.uid() then
    raise exception
      'Only the payment receiver can confirm or reject this settlement.';
  end if;

  if old.status <> 'pending' then
    raise exception
      'Only pending settlements can be confirmed or rejected.';
  end if;

  if new.id is distinct from old.id
     or new.house_id is distinct from old.house_id
     or new.from_member is distinct from old.from_member
     or new.to_member is distinct from old.to_member
     or new.amount is distinct from old.amount
     or new.settlement_date is distinct from old.settlement_date
     or new.notes is distinct from old.notes
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.proof_url is distinct from old.proof_url then
    raise exception
      'Settlement payment details cannot be changed during confirmation.';
  end if;

  if new.status not in (
    'confirmed',
    'rejected'
  ) then
    raise exception
      'Settlement must be confirmed or rejected.';
  end if;

  if new.status = 'confirmed' then

    if new.confirmed_by is distinct from auth.uid() then
      raise exception
        'Confirmed settlement must record the confirming user.';
    end if;

    if new.confirmed_at is null then
      raise exception
        'Confirmed settlement must record confirmation time.';
    end if;

    if new.rejected_by is not null
       or new.rejected_at is not null then
      raise exception
        'Confirmed settlement cannot contain rejection metadata.';
    end if;

  end if;

  if new.status = 'rejected' then

    if new.rejected_by is distinct from auth.uid() then
      raise exception
        'Rejected settlement must record the rejecting user.';
    end if;

    if new.rejected_at is null then
      raise exception
        'Rejected settlement must record rejection time.';
    end if;

    if new.confirmed_by is not null
       or new.confirmed_at is not null then
      raise exception
        'Rejected settlement cannot contain confirmation metadata.';
    end if;

  end if;

  return new;
end;
$function$;



-- ============================================================
-- TRIGGERS
-- ============================================================

drop trigger if exists trg_validate_expense_comment_house
on public.expense_comments;

create trigger trg_validate_expense_comment_house
before insert or update
on public.expense_comments
for each row
execute function public.validate_expense_comment_house();


drop trigger if exists trg_validate_expense_item_split_house
on public.expense_item_splits;

create trigger trg_validate_expense_item_split_house
before insert or update
on public.expense_item_splits
for each row
execute function public.validate_expense_item_split_house();


drop trigger if exists trg_validate_expense_split_house
on public.expense_splits;

create trigger trg_validate_expense_split_house
before insert or update
on public.expense_splits
for each row
execute function public.validate_expense_split_house();


drop trigger if exists trg_validate_expense_house_integrity
on public.expenses;

create trigger trg_validate_expense_house_integrity
before insert or update
on public.expenses
for each row
execute function public.validate_expense_house_integrity();


drop trigger if exists trg_validate_grocery_item_member_house
on public.grocery_item_members;

create trigger trg_validate_grocery_item_member_house
before insert or update
on public.grocery_item_members
for each row
execute function public.validate_grocery_item_member_house();


drop trigger if exists grocery_items_set_updated_at
on public.grocery_items;

create trigger grocery_items_set_updated_at
before update
on public.grocery_items
for each row
execute function public.set_updated_at();


drop trigger if exists trg_validate_grocery_run_member_house
on public.grocery_run_members;

create trigger trg_validate_grocery_run_member_house
before insert or update
on public.grocery_run_members
for each row
execute function public.validate_grocery_run_member_house();


drop trigger if exists grocery_runs_set_updated_at
on public.grocery_runs;

create trigger grocery_runs_set_updated_at
before update
on public.grocery_runs
for each row
execute function public.set_updated_at();


drop trigger if exists trg_validate_grocery_run_expense_house
on public.grocery_runs;

create trigger trg_validate_grocery_run_expense_house
before insert or update
on public.grocery_runs
for each row
execute function public.validate_grocery_run_expense_house();


drop trigger if exists trg_validate_settlement_confirmation_update
on public.settlements;

create trigger trg_validate_settlement_confirmation_update
before update
on public.settlements
for each row
execute function public.validate_settlement_confirmation_update();


drop trigger if exists trg_validate_settlement_house_integrity
on public.settlements;

create trigger trg_validate_settlement_house_integrity
before insert or update
on public.settlements
for each row
execute function public.validate_settlement_house_integrity();



-- ============================================================
-- RECURRING BILL HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_recurring_bill_house_integrity()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin

  -- Payer must belong to the same house
  if not public.house_member_belongs_to_house(
    new.paid_by,
    new.house_id
  ) then
    raise exception
      'Recurring bill payer must belong to the same house.';
  end if;

  -- Existing recurring bills cannot be moved
  -- into a different house.
  if tg_op = 'UPDATE'
     and new.house_id is distinct from old.house_id then
    raise exception
      'Recurring bill cannot be moved to another house.';
  end if;

  return new;
end;
$function$;


drop trigger if exists trg_validate_recurring_bill_house_integrity
on public.recurring_bills;

create trigger trg_validate_recurring_bill_house_integrity
before insert or update
on public.recurring_bills
for each row
execute function public.validate_recurring_bill_house_integrity();


-- ============================================================
-- RECURRING BILL SPLIT HOUSE INTEGRITY
-- ============================================================

create or replace function public.validate_recurring_bill_split_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_house_id uuid;
begin

  select rb.house_id
  into v_house_id
  from public.recurring_bills rb
  where rb.id = new.recurring_bill_id;

  if v_house_id is null then
    raise exception
      'Recurring bill does not exist.';
  end if;

  if not public.house_member_belongs_to_house(
    new.member_id,
    v_house_id
  ) then
    raise exception
      'Recurring bill split member must belong to the same house.';
  end if;

  return new;
end;
$function$;


drop trigger if exists trg_validate_recurring_bill_split_house
on public.recurring_bill_splits;

create trigger trg_validate_recurring_bill_split_house
before insert or update
on public.recurring_bill_splits
for each row
execute function public.validate_recurring_bill_split_house();


-- ============================================================
-- EXPENSE / RECURRING BILL LINK INTEGRITY
-- ============================================================

create or replace function public.validate_expense_recurring_bill_house()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_recurring_house_id uuid;
begin

  -- Normal expenses do not need a recurring bill.
  if new.recurring_bill_id is null then
    return new;
  end if;

  select rb.house_id
  into v_recurring_house_id
  from public.recurring_bills rb
  where rb.id = new.recurring_bill_id;

  if v_recurring_house_id is null then
    raise exception
      'Linked recurring bill does not exist.';
  end if;

  if new.house_id <> v_recurring_house_id then
    raise exception
      'Expense and recurring bill must belong to the same house.';
  end if;

  return new;
end;
$function$;


drop trigger if exists trg_validate_expense_recurring_bill_house
on public.expenses;

create trigger trg_validate_expense_recurring_bill_house
before insert or update
on public.expenses
for each row
execute function public.validate_expense_recurring_bill_house();


-- ============================================================
-- REMOVE REDUNDANT LEGACY RLS POLICIES
-- ============================================================

drop policy if exists
  "House creators can delete expense splits"
on public.expense_splits;

drop policy if exists
  "House creators can delete settlements"
on public.settlements;


-- ============================================================
-- NARROW HOUSE MEMBER OWNER PERMISSIONS
-- ============================================================

drop policy if exists
  "House creators can update members"
on public.house_members;

drop policy if exists
  "House creators can delete members"
on public.house_members;


-- ============================================================
-- EXPENSE BALANCE GROUP
-- ============================================================

alter table public.expenses
add column if not exists balance_group text;

update public.expenses
set balance_group = 'big_bill'
where recurring_bill_id is not null
  and balance_group is null;

update public.expenses e
set balance_group = 'daily'
where e.balance_group is null
  and exists (
    select 1
    from public.grocery_runs gr
    where gr.expense_id = e.id
  );

update public.expenses
set balance_group = 'daily'
where balance_group is null;

alter table public.expenses
alter column balance_group
set default 'daily';

alter table public.expenses
alter column balance_group
set not null;

alter table public.expenses
drop constraint if exists expenses_balance_group_check;

alter table public.expenses
add constraint expenses_balance_group_check
check (
  balance_group in (
    'big_bill',
    'daily'
  )
);



begin;

-- Remove the older overload without balance_group.
drop function if exists public.replace_expense_structure(
  uuid,
  uuid,
  text,
  numeric,
  text,
  uuid,
  boolean,
  date,
  text,
  text,
  jsonb,
  jsonb
);

-- Remove the current overload with balance_group.
drop function if exists public.replace_expense_structure(
  uuid,
  uuid,
  text,
  numeric,
  text,
  uuid,
  boolean,
  date,
  text,
  text,
  text,
  jsonb,
  jsonb
);

-- Create the single final version.
create function public.replace_expense_structure(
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
  p_item_rows jsonb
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

  -- ========================================
  -- VALIDATE BALANCE GROUP
  -- ========================================

  if p_balance_group not in (
    'big_bill',
    'daily'
  ) then
    raise exception
      'Invalid expense balance group.';
  end if;

  -- ========================================
  -- VALIDATE ITEMIZED ADJUSTMENT
  -- ========================================

  if p_itemized_adjustment is null then
    p_itemized_adjustment := 0;
  end if;

  if
    p_itemized_adjustment < -1
    or p_itemized_adjustment > 1
  then
    raise exception
      'Invalid itemized adjustment.';
  end if;

  -- Normal expenses must not carry
  -- receipt/itemized adjustments.
  if
    not p_is_itemized
    and p_itemized_adjustment <> 0
  then
    raise exception
      'Normal expenses cannot have an itemized adjustment.';
  end if;

  -- ========================================
  -- UPDATE EXPENSE
  -- ========================================

  update public.expenses
  set
    title = p_title,
    amount = p_amount,
    category = p_category,
    paid_by = p_paid_by,
    split_method = 'exact',
    is_itemized = p_is_itemized,
    itemized_adjustment =
      case
        when p_is_itemized
          then p_itemized_adjustment
        else 0
      end,
    expense_date = p_expense_date,
    notes = p_notes,
    receipt_url = p_receipt_url,
    balance_group = p_balance_group
  where id = p_expense_id
    and house_id = p_house_id;

  if not found then
    raise exception
      'Expense could not be updated.';
  end if;

  -- ========================================
  -- REPLACE AGGREGATE SPLITS
  -- ========================================

  delete from public.expense_splits
  where expense_id = p_expense_id;

  for v_split in
    select *
    from jsonb_array_elements(
      coalesce(
        p_split_rows,
        '[]'::jsonb
      )
    )
  loop
    insert into public.expense_splits (
      expense_id,
      member_id,
      amount_owed
    )
    values (
      p_expense_id,
      (
        v_split->>'member_id'
      )::uuid,
      (
        v_split->>'amount_owed'
      )::numeric
    );
  end loop;

  -- ========================================
  -- REPLACE ITEMIZED DATA
  -- ========================================

  delete from public.expense_items
  where expense_id = p_expense_id;

  if p_is_itemized then

    for v_item in
      select *
      from jsonb_array_elements(
        coalesce(
          p_item_rows,
          '[]'::jsonb
        )
      )
    loop

      insert into public.expense_items (
        expense_id,
        name,
        quantity,
        total_amount,
        sort_order
      )
      values (
        p_expense_id,
        v_item->>'name',
        (
          v_item->>'quantity'
        )::numeric,
        (
          v_item->>'total_amount'
        )::numeric,
        (
          v_item->>'sort_order'
        )::integer
      )
      returning id
      into v_created_item_id;

      for v_split in
        select *
        from jsonb_array_elements(
          coalesce(
            v_item->'splits',
            '[]'::jsonb
          )
        )
      loop

        insert into public.expense_item_splits (
          item_id,
          member_id,
          amount_owed
        )
        values (
          v_created_item_id,
          (
            v_split->>'member_id'
          )::uuid,
          (
            v_split->>'amount_owed'
          )::numeric
        );

      end loop;
    end loop;
  end if;

end;
$function$;

revoke all
on function public.replace_expense_structure(
  uuid,
  uuid,
  text,
  numeric,
  text,
  uuid,
  boolean,
  numeric,
  date,
  text,
  text,
  text,
  jsonb,
  jsonb
)
from public;

grant execute
on function public.replace_expense_structure(
  uuid,
  uuid,
  text,
  numeric,
  text,
  uuid,
  boolean,
  numeric,
  date,
  text,
  text,
  text,
  jsonb,
  jsonb
)
to authenticated;

commit;


alter table public.expenses
add column if not exists itemized_adjustment numeric(10,2) not null default 0;

alter table public.expenses
drop constraint if exists expenses_itemized_adjustment_reasonable;

alter table public.expenses
add constraint expenses_itemized_adjustment_reasonable
check (
  itemized_adjustment >= -1.00
  and itemized_adjustment <= 1.00
);