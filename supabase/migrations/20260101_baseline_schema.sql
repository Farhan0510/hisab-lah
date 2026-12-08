-- ============================================================
-- Hisab Lah baseline schema snapshot (schema only, no data)
-- Generated from the production catalogs on 2026-12-08 (PostgreSQL 17.11)
-- Reflects the CURRENT production state, which already includes
-- 20260901_v2_hardening.sql. Sorts before it; re-running the hardening
-- file afterwards is idempotent.
-- Order: extensions, tables, functions, foreign keys, indexes, triggers,
--        RLS, policies, grants, storage buckets + storage policies.
-- ============================================================

set check_function_bodies = off;
set search_path = public;


-- ============================================================
-- EXTENSIONS
-- ============================================================

create extension if not exists "pgcrypto" with schema "extensions";
create extension if not exists "uuid-ossp" with schema "extensions";

-- ============================================================
-- TABLES
-- ============================================================

create table if not exists public."audit_logs" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "user_id" uuid,
  "action" text not null,
  "entity_type" text not null,
  "entity_id" uuid,
  "description" text not null,
  "metadata" jsonb,
  "created_at" timestamp with time zone default now() not null,
  constraint "audit_logs_pkey" PRIMARY KEY (id)
);

create table if not exists public."expense_comments" (
  "id" uuid default gen_random_uuid() not null,
  "expense_id" uuid not null,
  "house_id" uuid not null,
  "user_id" uuid not null,
  "comment" text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "expense_comments_pkey" PRIMARY KEY (id)
);

create table if not exists public."expense_item_splits" (
  "id" uuid default gen_random_uuid() not null,
  "item_id" uuid not null,
  "member_id" uuid not null,
  "amount_owed" numeric(12,2) not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "expense_item_splits_pkey" PRIMARY KEY (id),
  constraint "expense_item_member_unique" UNIQUE (item_id, member_id),
  constraint "expense_item_splits_amount_check" CHECK ((amount_owed >= (0)::numeric))
);

create table if not exists public."expense_items" (
  "id" uuid default gen_random_uuid() not null,
  "expense_id" uuid not null,
  "name" text not null,
  "quantity" numeric(10,2) default 1 not null,
  "total_amount" numeric(12,2) not null,
  "sort_order" integer default 0 not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "expense_items_pkey" PRIMARY KEY (id),
  constraint "expense_items_amount_check" CHECK ((total_amount >= (0)::numeric)),
  constraint "expense_items_name_check" CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  constraint "expense_items_quantity_check" CHECK ((quantity > (0)::numeric))
);

create table if not exists public."expense_splits" (
  "id" uuid default gen_random_uuid() not null,
  "expense_id" uuid not null,
  "member_id" uuid not null,
  "amount_owed" numeric(12,2) not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "expense_splits_pkey" PRIMARY KEY (id),
  constraint "expense_splits_expense_id_member_id_key" UNIQUE (expense_id, member_id),
  constraint "expense_splits_amount_owed_check" CHECK ((amount_owed >= (0)::numeric))
);

create table if not exists public."expenses" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "title" text not null,
  "category" text default 'other'::text not null,
  "amount" numeric(12,2) not null,
  "paid_by" uuid not null,
  "split_method" text default 'equal'::text not null,
  "expense_date" date default CURRENT_DATE not null,
  "notes" text,
  "receipt_url" text,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  "recurring_bill_id" uuid,
  "recurring_due_date" date,
  "is_itemized" boolean default false not null,
  "balance_group" text default 'daily'::text not null,
  "itemized_adjustment" numeric(10,2) default 0 not null,
  constraint "expenses_pkey" PRIMARY KEY (id),
  constraint "expenses_amount_check" CHECK ((amount > (0)::numeric)),
  constraint "expenses_balance_group_check" CHECK ((balance_group = ANY (ARRAY['big_bill'::text, 'daily'::text]))),
  constraint "expenses_category_check" CHECK (((length(TRIM(BOTH FROM category)) >= 1) AND (length(TRIM(BOTH FROM category)) <= 80))),
  constraint "expenses_itemized_adjustment_only_for_itemized" CHECK (((is_itemized = true) OR (itemized_adjustment = (0)::numeric))),
  constraint "expenses_itemized_adjustment_reasonable" CHECK (((itemized_adjustment >= '-1.00'::numeric) AND (itemized_adjustment <= 1.00))),
  constraint "expenses_split_method_check" CHECK ((split_method = ANY (ARRAY['equal'::text, 'exact'::text, 'percentage'::text, 'shares'::text])))
);

create table if not exists public."grocery_item_members" (
  "id" uuid default gen_random_uuid() not null,
  "grocery_item_id" uuid not null,
  "member_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "grocery_item_members_pkey" PRIMARY KEY (id),
  constraint "grocery_item_members_grocery_item_id_member_id_key" UNIQUE (grocery_item_id, member_id)
);

create table if not exists public."grocery_items" (
  "id" uuid default gen_random_uuid() not null,
  "grocery_run_id" uuid not null,
  "name" text not null,
  "quantity" numeric default 1 not null,
  "amount" numeric not null,
  "sort_order" integer default 0 not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "grocery_items_pkey" PRIMARY KEY (id),
  constraint "grocery_items_amount_check" CHECK ((amount >= (0)::numeric)),
  constraint "grocery_items_name_check" CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 160))),
  constraint "grocery_items_quantity_check" CHECK ((quantity > (0)::numeric))
);

create table if not exists public."grocery_run_members" (
  "id" uuid default gen_random_uuid() not null,
  "grocery_run_id" uuid not null,
  "member_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "grocery_run_members_pkey" PRIMARY KEY (id),
  constraint "grocery_run_members_grocery_run_id_member_id_key" UNIQUE (grocery_run_id, member_id)
);

create table if not exists public."grocery_runs" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "title" text not null,
  "shopping_date" date default CURRENT_DATE not null,
  "status" text default 'draft'::text not null,
  "created_by" uuid not null,
  "expense_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "grocery_runs_pkey" PRIMARY KEY (id),
  constraint "grocery_runs_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'completed'::text]))),
  constraint "grocery_runs_title_check" CHECK (((length(TRIM(BOTH FROM title)) >= 1) AND (length(TRIM(BOTH FROM title)) <= 120)))
);

create table if not exists public."house_categories" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "name" text not null,
  "emoji" text default '📦'::text not null,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "house_categories_pkey" PRIMARY KEY (id)
);

create table if not exists public."house_members" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "user_id" uuid,
  "display_name" text not null,
  "role" text default 'member'::text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "house_members_pkey" PRIMARY KEY (id),
  constraint "house_members_house_id_user_id_key" UNIQUE (house_id, user_id),
  constraint "house_members_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text])))
);

create table if not exists public."houses" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "invite_code" text not null,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "houses_pkey" PRIMARY KEY (id),
  constraint "houses_invite_code_key" UNIQUE (invite_code)
);

create table if not exists public."member_payment_methods" (
  "id" uuid default gen_random_uuid() not null,
  "house_member_id" uuid not null,
  "provider" text not null,
  "qr_path" text not null,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "member_payment_methods_pkey" PRIMARY KEY (id),
  constraint "member_payment_methods_house_member_provider_key" UNIQUE (house_member_id, provider),
  constraint "member_payment_methods_provider_check" CHECK ((provider = ANY (ARRAY['duitnow'::text, 'maybank'::text, 'tng'::text, 'other'::text])))
);

create table if not exists public."profiles" (
  "id" uuid not null,
  "display_name" text,
  "created_at" timestamp with time zone default now() not null,
  "avatar_url" text,
  constraint "profiles_pkey" PRIMARY KEY (id)
);

create table if not exists public."receipt_ocr_usage" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "receipt_ocr_usage_pkey" PRIMARY KEY (id)
);

create table if not exists public."recurring_bill_splits" (
  "id" uuid default gen_random_uuid() not null,
  "recurring_bill_id" uuid not null,
  "member_id" uuid not null,
  "split_value" numeric(12,4),
  "created_at" timestamp with time zone default now() not null,
  constraint "recurring_bill_splits_pkey" PRIMARY KEY (id),
  constraint "recurring_bill_splits_recurring_bill_id_member_id_key" UNIQUE (recurring_bill_id, member_id)
);

create table if not exists public."recurring_bills" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "title" text not null,
  "category" text default 'other'::text not null,
  "amount" numeric(12,2) not null,
  "paid_by" uuid not null,
  "frequency" text not null,
  "next_due_date" date not null,
  "notes" text,
  "is_active" boolean default true not null,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  "split_method" text default 'equal'::text not null,
  constraint "recurring_bills_pkey" PRIMARY KEY (id),
  constraint "recurring_bills_amount_check" CHECK ((amount > (0)::numeric)),
  constraint "recurring_bills_category_check" CHECK (((length(TRIM(BOTH FROM category)) >= 1) AND (length(TRIM(BOTH FROM category)) <= 80))),
  constraint "recurring_bills_frequency_check" CHECK ((frequency = ANY (ARRAY['weekly'::text, 'monthly'::text, 'yearly'::text]))),
  constraint "recurring_bills_split_method_check" CHECK ((split_method = ANY (ARRAY['equal'::text, 'exact'::text, 'percentage'::text, 'shares'::text])))
);

create table if not exists public."reminder_snoozes" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "house_id" uuid not null,
  "reminder_key" text not null,
  "snoozed_until" timestamp with time zone not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "reminder_snoozes_pkey" PRIMARY KEY (id),
  constraint "reminder_snoozes_user_id_house_id_reminder_key_key" UNIQUE (user_id, house_id, reminder_key)
);

create table if not exists public."settlements" (
  "id" uuid default gen_random_uuid() not null,
  "house_id" uuid not null,
  "from_member" uuid not null,
  "to_member" uuid not null,
  "amount" numeric(12,2) not null,
  "settlement_date" date default CURRENT_DATE not null,
  "notes" text,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  "proof_url" text,
  "status" text default 'confirmed'::text not null,
  "confirmed_by" uuid,
  "confirmed_at" timestamp with time zone,
  "rejected_by" uuid,
  "rejected_at" timestamp with time zone,
  constraint "settlements_pkey" PRIMARY KEY (id),
  constraint "settlements_amount_check" CHECK ((amount > (0)::numeric)),
  constraint "settlements_check" CHECK ((from_member <> to_member)),
  constraint "settlements_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'rejected'::text])))
);


-- ============================================================
-- FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.claim_house_member(target_member_id uuid, lookup_code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  current_user_id uuid;
  target_house_id uuid;
  existing_member_id uuid;
begin
  current_user_id := auth.uid();

  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select hm.house_id
  into target_house_id
  from public.house_members hm
  join public.houses h
    on h.id = hm.house_id
  where hm.id = target_member_id
    and hm.user_id is null
    and hm.role <> 'owner'
    and upper(h.invite_code) = upper(trim(lookup_code));

  if target_house_id is null then
    raise exception 'Invalid invite or roommate is unavailable';
  end if;

  select hm.id
  into existing_member_id
  from public.house_members hm
  where hm.house_id = target_house_id
    and hm.user_id = current_user_id
  limit 1;

  if existing_member_id is not null then
    raise exception 'You are already a member of this house';
  end if;

  update public.house_members
  set user_id = current_user_id
  where id = target_member_id
    and house_id = target_house_id
    and user_id is null
    and role <> 'owner';

  if not found then
    raise exception 'Could not claim member';
  end if;

  return target_house_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_house_completely(p_house_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_owner_id uuid;
  v_deleted_count integer;
begin

  -- =========================================
  -- VERIFY HOUSE + OWNER
  -- =========================================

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

  -- =========================================
  -- DELETE MEMBER-LINKED DEPENDENCIES
  -- =========================================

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

  -- =========================================
  -- DELETE HOUSE
  --
  -- SECURITY DEFINER lets this perform the
  -- owner-authorized delete without RLS
  -- silently reducing it to 0 affected rows.
  -- =========================================

  delete from public.houses
  where id = p_house_id;

  get diagnostics
    v_deleted_count = row_count;

  if v_deleted_count <> 1 then
    raise exception 'House could not be deleted.';
  end if;

end;
$function$;

CREATE OR REPLACE FUNCTION public.get_house_by_invite_code(lookup_code text)
 RETURNS TABLE(id uuid, name text, invite_code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin

  if auth.uid() is null then
    raise exception
      'Not authenticated';
  end if;

  return query
  select
    h.id,
    h.name,
    h.invite_code
  from public.houses h
  where upper(h.invite_code) =
        upper(trim(lookup_code))
  limit 1;

end;
$function$;

CREATE OR REPLACE FUNCTION public.get_unclaimed_house_members(lookup_house_id uuid, lookup_code text)
 RETURNS TABLE(id uuid, display_name text, role text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin

  if auth.uid() is null then
    raise exception
      'Not authenticated';
  end if;

  if not exists (
    select 1
    from public.houses h
    where h.id = lookup_house_id
      and upper(h.invite_code) =
          upper(trim(lookup_code))
  ) then
    raise exception
      'Invalid house invite';
  end if;

  return query
  select
    hm.id,
    hm.display_name,
    hm.role
  from public.house_members hm
  where hm.house_id =
        lookup_house_id
    and hm.user_id is null
    and hm.role <> 'owner'
  order by hm.created_at;

end;
$function$;

CREATE OR REPLACE FUNCTION public.house_member_belongs_to_house(p_member_id uuid, p_house_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.house_members hm
    where hm.id = p_member_id
      and hm.house_id = p_house_id
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_house_member(check_house_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.house_members hm
    where hm.house_id = check_house_id
      and hm.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.replace_expense_structure(p_expense_id uuid, p_house_id uuid, p_title text, p_amount numeric, p_category text, p_paid_by uuid, p_is_itemized boolean, p_itemized_adjustment numeric, p_expense_date date, p_notes text, p_receipt_url text, p_balance_group text, p_split_rows jsonb, p_item_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.replace_recurring_bill_structure(p_bill_id uuid, p_house_id uuid, p_title text, p_category text, p_amount numeric, p_paid_by uuid, p_frequency text, p_next_due_date date, p_notes text, p_split_method text, p_split_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  split_row jsonb;
begin
  -- =========================================
  -- UPDATE BILL
  -- =========================================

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

  -- =========================================
  -- REMOVE OLD SPLITS
  -- =========================================

  delete from public.recurring_bill_splits
  where recurring_bill_id = p_bill_id;

  -- =========================================
  -- INSERT NEW SPLITS
  -- =========================================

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

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.shares_house_with_user(target_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.house_members me
    join public.house_members other
      on other.house_id = me.house_id
    where me.user_id = auth.uid()
      and other.user_id = target_user_id
  );
$function$;

CREATE OR REPLACE FUNCTION public.validate_expense_comment_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_expense_house_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_expense_item_split_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_expense_recurring_bill_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_expense_split_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_grocery_item_member_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_grocery_run_expense_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_expense_house_id uuid;
begin

  if tg_op = 'UPDATE'
     and new.house_id is distinct from old.house_id then
    raise exception
      'Grocery run cannot be moved to another house.';
  end if;

  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by then
    raise exception
      'Grocery run creator cannot be changed.';
  end if;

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

CREATE OR REPLACE FUNCTION public.validate_grocery_run_member_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_recurring_bill_house_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin

  -- Payer must belong to the same house.
  if not public.house_member_belongs_to_house(
    new.paid_by,
    new.house_id
  ) then
    raise exception
      'Recurring bill payer must belong to the same house.';
  end if;

  -- Existing recurring bills cannot move house.
  if tg_op = 'UPDATE'
     and new.house_id is distinct from old.house_id then
    raise exception
      'Recurring bill cannot be moved to another house.';
  end if;

  -- Ownership cannot be transferred.
  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by then
    raise exception
      'Recurring bill creator cannot be changed.';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_recurring_bill_split_house()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.validate_settlement_confirmation_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_receiver_user_id uuid;
begin

  /*
   * This trigger is intended for the receiver's
   * pending -> confirmed/rejected action.
   */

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


  -- -------------------------------------------------------
  -- Settlement must currently be pending
  -- -------------------------------------------------------

  if old.status <> 'pending' then
    raise exception
      'Only pending settlements can be confirmed or rejected.';
  end if;


  -- -------------------------------------------------------
  -- Receiver may not modify core payment information
  -- -------------------------------------------------------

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


  -- -------------------------------------------------------
  -- Only valid state transitions
  -- -------------------------------------------------------

  if new.status not in (
    'confirmed',
    'rejected'
  ) then
    raise exception
      'Settlement must be confirmed or rejected.';
  end if;


  -- -------------------------------------------------------
  -- CONFIRMED
  -- -------------------------------------------------------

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


  -- -------------------------------------------------------
  -- REJECTED
  -- -------------------------------------------------------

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

CREATE OR REPLACE FUNCTION public.validate_settlement_house_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  if tg_op = 'UPDATE'
     and new.created_by is distinct from old.created_by then
    raise exception
      'Settlement creator cannot be changed.';
  end if;

  return new;
end;
$function$;


-- ============================================================
-- FOREIGN KEYS
-- ============================================================

alter table public."audit_logs" add constraint "audit_logs_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."audit_logs" add constraint "audit_logs_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."expense_comments" add constraint "expense_comments_expense_id_fkey" FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE;
alter table public."expense_comments" add constraint "expense_comments_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."expense_comments" add constraint "expense_comments_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."expense_item_splits" add constraint "expense_item_splits_item_id_fkey" FOREIGN KEY (item_id) REFERENCES expense_items(id) ON DELETE CASCADE;
alter table public."expense_item_splits" add constraint "expense_item_splits_member_id_fkey" FOREIGN KEY (member_id) REFERENCES house_members(id) ON DELETE CASCADE;
alter table public."expense_items" add constraint "expense_items_expense_id_fkey" FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE;
alter table public."expense_splits" add constraint "expense_splits_expense_id_fkey" FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE;
alter table public."expense_splits" add constraint "expense_splits_member_id_fkey" FOREIGN KEY (member_id) REFERENCES house_members(id);
alter table public."expenses" add constraint "expenses_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."expenses" add constraint "expenses_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."expenses" add constraint "expenses_paid_by_fkey" FOREIGN KEY (paid_by) REFERENCES house_members(id);
alter table public."expenses" add constraint "expenses_recurring_bill_id_fkey" FOREIGN KEY (recurring_bill_id) REFERENCES recurring_bills(id) ON DELETE SET NULL;
alter table public."grocery_item_members" add constraint "grocery_item_members_grocery_item_id_fkey" FOREIGN KEY (grocery_item_id) REFERENCES grocery_items(id) ON DELETE CASCADE;
alter table public."grocery_item_members" add constraint "grocery_item_members_member_id_fkey" FOREIGN KEY (member_id) REFERENCES house_members(id) ON DELETE CASCADE;
alter table public."grocery_items" add constraint "grocery_items_grocery_run_id_fkey" FOREIGN KEY (grocery_run_id) REFERENCES grocery_runs(id) ON DELETE CASCADE;
alter table public."grocery_run_members" add constraint "grocery_run_members_grocery_run_id_fkey" FOREIGN KEY (grocery_run_id) REFERENCES grocery_runs(id) ON DELETE CASCADE;
alter table public."grocery_run_members" add constraint "grocery_run_members_member_id_fkey" FOREIGN KEY (member_id) REFERENCES house_members(id) ON DELETE CASCADE;
alter table public."grocery_runs" add constraint "grocery_runs_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."grocery_runs" add constraint "grocery_runs_expense_id_fkey" FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE;
alter table public."grocery_runs" add constraint "grocery_runs_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."house_categories" add constraint "house_categories_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."house_categories" add constraint "house_categories_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."house_members" add constraint "house_members_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."house_members" add constraint "house_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."houses" add constraint "houses_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."member_payment_methods" add constraint "member_payment_methods_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."member_payment_methods" add constraint "member_payment_methods_house_member_id_fkey" FOREIGN KEY (house_member_id) REFERENCES house_members(id) ON DELETE CASCADE;
alter table public."profiles" add constraint "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."receipt_ocr_usage" add constraint "receipt_ocr_usage_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."recurring_bill_splits" add constraint "recurring_bill_splits_member_id_fkey" FOREIGN KEY (member_id) REFERENCES house_members(id) ON DELETE CASCADE;
alter table public."recurring_bill_splits" add constraint "recurring_bill_splits_recurring_bill_id_fkey" FOREIGN KEY (recurring_bill_id) REFERENCES recurring_bills(id) ON DELETE CASCADE;
alter table public."recurring_bills" add constraint "recurring_bills_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."recurring_bills" add constraint "recurring_bills_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."recurring_bills" add constraint "recurring_bills_paid_by_fkey" FOREIGN KEY (paid_by) REFERENCES house_members(id);
alter table public."reminder_snoozes" add constraint "reminder_snoozes_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."reminder_snoozes" add constraint "reminder_snoozes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."settlements" add constraint "settlements_confirmed_by_fkey" FOREIGN KEY (confirmed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."settlements" add constraint "settlements_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public."settlements" add constraint "settlements_from_member_fkey" FOREIGN KEY (from_member) REFERENCES house_members(id);
alter table public."settlements" add constraint "settlements_house_id_fkey" FOREIGN KEY (house_id) REFERENCES houses(id) ON DELETE CASCADE;
alter table public."settlements" add constraint "settlements_rejected_by_fkey" FOREIGN KEY (rejected_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."settlements" add constraint "settlements_to_member_fkey" FOREIGN KEY (to_member) REFERENCES house_members(id);

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS expense_item_splits_item_id_idx ON public.expense_item_splits USING btree (item_id);
CREATE INDEX IF NOT EXISTS expense_item_splits_member_id_idx ON public.expense_item_splits USING btree (member_id);
CREATE INDEX IF NOT EXISTS expense_items_expense_id_idx ON public.expense_items USING btree (expense_id);
CREATE INDEX IF NOT EXISTS expense_splits_expense_id_idx ON public.expense_splits USING btree (expense_id);
CREATE INDEX IF NOT EXISTS expense_splits_member_id_idx ON public.expense_splits USING btree (member_id);
CREATE INDEX IF NOT EXISTS expenses_house_id_idx ON public.expenses USING btree (house_id);
CREATE INDEX IF NOT EXISTS expenses_paid_by_idx ON public.expenses USING btree (paid_by);
CREATE UNIQUE INDEX IF NOT EXISTS expenses_recurring_cycle_unique ON public.expenses USING btree (recurring_bill_id, recurring_due_date) WHERE (recurring_bill_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS grocery_item_members_item_idx ON public.grocery_item_members USING btree (grocery_item_id);
CREATE INDEX IF NOT EXISTS grocery_item_members_member_idx ON public.grocery_item_members USING btree (member_id);
CREATE INDEX IF NOT EXISTS grocery_items_run_sort_idx ON public.grocery_items USING btree (grocery_run_id, sort_order);
CREATE INDEX IF NOT EXISTS grocery_run_members_run_idx ON public.grocery_run_members USING btree (grocery_run_id);
CREATE UNIQUE INDEX IF NOT EXISTS grocery_runs_expense_unique ON public.grocery_runs USING btree (expense_id) WHERE (expense_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS grocery_runs_house_date_idx ON public.grocery_runs USING btree (house_id, shopping_date DESC);
CREATE UNIQUE INDEX IF NOT EXISTS house_categories_house_name_unique ON public.house_categories USING btree (house_id, lower(name));
CREATE INDEX IF NOT EXISTS house_members_house_id_idx ON public.house_members USING btree (house_id);
CREATE INDEX IF NOT EXISTS house_members_user_id_idx ON public.house_members USING btree (user_id);
CREATE INDEX IF NOT EXISTS receipt_ocr_usage_user_created_idx ON public.receipt_ocr_usage USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS settlements_house_id_idx ON public.settlements USING btree (house_id);

-- ============================================================
-- TRIGGERS
-- ============================================================

drop trigger if exists "trg_validate_expense_comment_house" on public."expense_comments";
CREATE TRIGGER trg_validate_expense_comment_house BEFORE INSERT OR UPDATE ON public.expense_comments FOR EACH ROW EXECUTE FUNCTION validate_expense_comment_house();
drop trigger if exists "trg_validate_expense_item_split_house" on public."expense_item_splits";
CREATE TRIGGER trg_validate_expense_item_split_house BEFORE INSERT OR UPDATE ON public.expense_item_splits FOR EACH ROW EXECUTE FUNCTION validate_expense_item_split_house();
drop trigger if exists "trg_validate_expense_split_house" on public."expense_splits";
CREATE TRIGGER trg_validate_expense_split_house BEFORE INSERT OR UPDATE ON public.expense_splits FOR EACH ROW EXECUTE FUNCTION validate_expense_split_house();
drop trigger if exists "trg_validate_expense_house_integrity" on public."expenses";
CREATE TRIGGER trg_validate_expense_house_integrity BEFORE INSERT OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION validate_expense_house_integrity();
drop trigger if exists "trg_validate_expense_recurring_bill_house" on public."expenses";
CREATE TRIGGER trg_validate_expense_recurring_bill_house BEFORE INSERT OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION validate_expense_recurring_bill_house();
drop trigger if exists "trg_validate_grocery_item_member_house" on public."grocery_item_members";
CREATE TRIGGER trg_validate_grocery_item_member_house BEFORE INSERT OR UPDATE ON public.grocery_item_members FOR EACH ROW EXECUTE FUNCTION validate_grocery_item_member_house();
drop trigger if exists "grocery_items_set_updated_at" on public."grocery_items";
CREATE TRIGGER grocery_items_set_updated_at BEFORE UPDATE ON public.grocery_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
drop trigger if exists "trg_validate_grocery_run_member_house" on public."grocery_run_members";
CREATE TRIGGER trg_validate_grocery_run_member_house BEFORE INSERT OR UPDATE ON public.grocery_run_members FOR EACH ROW EXECUTE FUNCTION validate_grocery_run_member_house();
drop trigger if exists "grocery_runs_set_updated_at" on public."grocery_runs";
CREATE TRIGGER grocery_runs_set_updated_at BEFORE UPDATE ON public.grocery_runs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
drop trigger if exists "trg_validate_grocery_run_expense_house" on public."grocery_runs";
CREATE TRIGGER trg_validate_grocery_run_expense_house BEFORE INSERT OR UPDATE ON public.grocery_runs FOR EACH ROW EXECUTE FUNCTION validate_grocery_run_expense_house();
drop trigger if exists "trg_validate_recurring_bill_split_house" on public."recurring_bill_splits";
CREATE TRIGGER trg_validate_recurring_bill_split_house BEFORE INSERT OR UPDATE ON public.recurring_bill_splits FOR EACH ROW EXECUTE FUNCTION validate_recurring_bill_split_house();
drop trigger if exists "trg_validate_recurring_bill_house_integrity" on public."recurring_bills";
CREATE TRIGGER trg_validate_recurring_bill_house_integrity BEFORE INSERT OR UPDATE ON public.recurring_bills FOR EACH ROW EXECUTE FUNCTION validate_recurring_bill_house_integrity();
drop trigger if exists "trg_validate_settlement_confirmation_update" on public."settlements";
CREATE TRIGGER trg_validate_settlement_confirmation_update BEFORE UPDATE ON public.settlements FOR EACH ROW EXECUTE FUNCTION validate_settlement_confirmation_update();
drop trigger if exists "trg_validate_settlement_house_integrity" on public."settlements";
CREATE TRIGGER trg_validate_settlement_house_integrity BEFORE INSERT OR UPDATE ON public.settlements FOR EACH ROW EXECUTE FUNCTION validate_settlement_house_integrity();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table public."audit_logs" enable row level security;
alter table public."expense_comments" enable row level security;
alter table public."expense_item_splits" enable row level security;
alter table public."expense_items" enable row level security;
alter table public."expense_splits" enable row level security;
alter table public."expenses" enable row level security;
alter table public."grocery_item_members" enable row level security;
alter table public."grocery_items" enable row level security;
alter table public."grocery_run_members" enable row level security;
alter table public."grocery_runs" enable row level security;
alter table public."house_categories" enable row level security;
alter table public."house_members" enable row level security;
alter table public."houses" enable row level security;
alter table public."member_payment_methods" enable row level security;
alter table public."profiles" enable row level security;
alter table public."receipt_ocr_usage" enable row level security;
alter table public."recurring_bill_splits" enable row level security;
alter table public."recurring_bills" enable row level security;
alter table public."reminder_snoozes" enable row level security;
alter table public."settlements" enable row level security;

-- ============================================================
-- POLICIES (public)
-- ============================================================

drop policy if exists "House members can create audit logs" on public."audit_logs";
create policy "House members can create audit logs" on public."audit_logs" as permissive for insert to "authenticated"
  with check (((user_id = auth.uid()) AND is_house_member(house_id)));

drop policy if exists "House members can view audit logs" on public."audit_logs";
create policy "House members can view audit logs" on public."audit_logs" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "House members can add expense comments" on public."expense_comments";
create policy "House members can add expense comments" on public."expense_comments" as permissive for insert to "authenticated"
  with check (((user_id = auth.uid()) AND is_house_member(house_id)));

drop policy if exists "House members can view expense comments" on public."expense_comments";
create policy "House members can view expense comments" on public."expense_comments" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "Users can delete own expense comments" on public."expense_comments";
create policy "Users can delete own expense comments" on public."expense_comments" as permissive for delete to "authenticated"
  using (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = expense_comments.house_id) AND (h.created_by = auth.uid()))))));

drop policy if exists "House members can create item splits" on public."expense_item_splits";
create policy "House members can create item splits" on public."expense_item_splits" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM ((expense_items ei
     JOIN expenses e ON ((e.id = ei.expense_id)))
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((ei.id = expense_item_splits.item_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can delete item splits" on public."expense_item_splits";
create policy "House members can delete item splits" on public."expense_item_splits" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM ((expense_items ei
     JOIN expenses e ON ((e.id = ei.expense_id)))
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((ei.id = expense_item_splits.item_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can update item splits" on public."expense_item_splits";
create policy "House members can update item splits" on public."expense_item_splits" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM ((expense_items ei
     JOIN expenses e ON ((e.id = ei.expense_id)))
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((ei.id = expense_item_splits.item_id) AND (hm.user_id = auth.uid())))))
  with check ((EXISTS ( SELECT 1
   FROM ((expense_items ei
     JOIN expenses e ON ((e.id = ei.expense_id)))
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((ei.id = expense_item_splits.item_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can view item splits" on public."expense_item_splits";
create policy "House members can view item splits" on public."expense_item_splits" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM ((expense_items ei
     JOIN expenses e ON ((e.id = ei.expense_id)))
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((ei.id = expense_item_splits.item_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can create expense items" on public."expense_items";
create policy "House members can create expense items" on public."expense_items" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM (expenses e
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((e.id = expense_items.expense_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can delete expense items" on public."expense_items";
create policy "House members can delete expense items" on public."expense_items" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (expenses e
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((e.id = expense_items.expense_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can update expense items" on public."expense_items";
create policy "House members can update expense items" on public."expense_items" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (expenses e
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((e.id = expense_items.expense_id) AND (hm.user_id = auth.uid())))))
  with check ((EXISTS ( SELECT 1
   FROM (expenses e
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((e.id = expense_items.expense_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "House members can view expense items" on public."expense_items";
create policy "House members can view expense items" on public."expense_items" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (expenses e
     JOIN house_members hm ON ((hm.house_id = e.house_id)))
  WHERE ((e.id = expense_items.expense_id) AND (hm.user_id = auth.uid())))));

drop policy if exists "Expense creators can create splits" on public."expense_splits";
create policy "Expense creators can create splits" on public."expense_splits" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM expenses e
  WHERE ((e.id = expense_splits.expense_id) AND (e.created_by = ( SELECT auth.uid() AS uid)) AND is_house_member(e.house_id)))));

drop policy if exists "Expense creators can delete own expense splits" on public."expense_splits";
create policy "Expense creators can delete own expense splits" on public."expense_splits" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM expenses e
  WHERE ((e.id = expense_splits.expense_id) AND ((e.created_by = ( SELECT auth.uid() AS uid)) OR (e.house_id IN ( SELECT h.id
           FROM houses h
          WHERE (h.created_by = ( SELECT auth.uid() AS uid)))))))));

drop policy if exists "House creators can create expense splits" on public."expense_splits";
create policy "House creators can create expense splits" on public."expense_splits" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM (expenses
     JOIN houses ON ((houses.id = expenses.house_id)))
  WHERE ((expenses.id = expense_splits.expense_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House creators can update expense splits" on public."expense_splits";
create policy "House creators can update expense splits" on public."expense_splits" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (expenses
     JOIN houses ON ((houses.id = expenses.house_id)))
  WHERE ((expenses.id = expense_splits.expense_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House creators can view expense splits" on public."expense_splits";
create policy "House creators can view expense splits" on public."expense_splits" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (expenses
     JOIN houses ON ((houses.id = expenses.house_id)))
  WHERE ((expenses.id = expense_splits.expense_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House members can view expense splits" on public."expense_splits";
create policy "House members can view expense splits" on public."expense_splits" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM expenses e
  WHERE ((e.id = expense_splits.expense_id) AND is_house_member(e.house_id)))));

drop policy if exists "Expense creators can delete own expenses" on public."expenses";
create policy "Expense creators can delete own expenses" on public."expenses" as permissive for delete to "authenticated"
  using ((created_by = ( SELECT auth.uid() AS uid)));

drop policy if exists "Expense creators can update own expenses" on public."expenses";
create policy "Expense creators can update own expenses" on public."expenses" as permissive for update to "authenticated"
  using ((created_by = ( SELECT auth.uid() AS uid)))
  with check ((created_by = ( SELECT auth.uid() AS uid)));

drop policy if exists "House creators can create expenses" on public."expenses";
create policy "House creators can create expenses" on public."expenses" as permissive for insert to "authenticated"
  with check (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = expenses.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "House creators can delete expenses" on public."expenses";
create policy "House creators can delete expenses" on public."expenses" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = expenses.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House creators can update expenses" on public."expenses";
create policy "House creators can update expenses" on public."expenses" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = expenses.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House creators can view expenses" on public."expenses";
create policy "House creators can view expenses" on public."expenses" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = expenses.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House members can create expenses" on public."expenses";
create policy "House members can create expenses" on public."expenses" as permissive for insert to "authenticated"
  with check (((created_by = ( SELECT auth.uid() AS uid)) AND is_house_member(house_id)));

drop policy if exists "House members can view expenses" on public."expenses";
create policy "House members can view expenses" on public."expenses" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "Members add grocery item assignments" on public."grocery_item_members";
create policy "Members add grocery item assignments" on public."grocery_item_members" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM (grocery_items gi
     JOIN grocery_runs gr ON ((gr.id = gi.grocery_run_id)))
  WHERE ((gi.id = grocery_item_members.grocery_item_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members remove grocery item assignments" on public."grocery_item_members";
create policy "Members remove grocery item assignments" on public."grocery_item_members" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (grocery_items gi
     JOIN grocery_runs gr ON ((gr.id = gi.grocery_run_id)))
  WHERE ((gi.id = grocery_item_members.grocery_item_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members view grocery item assignments" on public."grocery_item_members";
create policy "Members view grocery item assignments" on public."grocery_item_members" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (grocery_items gi
     JOIN grocery_runs gr ON ((gr.id = gi.grocery_run_id)))
  WHERE ((gi.id = grocery_item_members.grocery_item_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members add grocery items" on public."grocery_items";
create policy "Members add grocery items" on public."grocery_items" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_items.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members delete grocery items" on public."grocery_items";
create policy "Members delete grocery items" on public."grocery_items" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_items.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members update grocery items" on public."grocery_items";
create policy "Members update grocery items" on public."grocery_items" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_items.grocery_run_id) AND is_house_member(gr.house_id)))))
  with check ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_items.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members view grocery items" on public."grocery_items";
create policy "Members view grocery items" on public."grocery_items" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_items.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members add grocery participants" on public."grocery_run_members";
create policy "Members add grocery participants" on public."grocery_run_members" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_run_members.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members remove grocery participants" on public."grocery_run_members";
create policy "Members remove grocery participants" on public."grocery_run_members" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_run_members.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Members view grocery participants" on public."grocery_run_members";
create policy "Members view grocery participants" on public."grocery_run_members" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM grocery_runs gr
  WHERE ((gr.id = grocery_run_members.grocery_run_id) AND is_house_member(gr.house_id)))));

drop policy if exists "Creator or owner deletes grocery runs" on public."grocery_runs";
create policy "Creator or owner deletes grocery runs" on public."grocery_runs" as permissive for delete to "authenticated"
  using (((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = grocery_runs.house_id) AND (h.created_by = auth.uid()))))));

drop policy if exists "Members create grocery runs" on public."grocery_runs";
create policy "Members create grocery runs" on public."grocery_runs" as permissive for insert to "authenticated"
  with check (((created_by = auth.uid()) AND is_house_member(house_id)));

drop policy if exists "Members update grocery runs" on public."grocery_runs";
create policy "Members update grocery runs" on public."grocery_runs" as permissive for update to "authenticated"
  using (is_house_member(house_id))
  with check (is_house_member(house_id));

drop policy if exists "Members view grocery runs" on public."grocery_runs";
create policy "Members view grocery runs" on public."grocery_runs" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "Category creator or house owner can delete categories" on public."house_categories";
create policy "Category creator or house owner can delete categories" on public."house_categories" as permissive for delete to "authenticated"
  using (((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = house_categories.house_id) AND (h.created_by = auth.uid()))))));

drop policy if exists "Category creator or house owner can update categories" on public."house_categories";
create policy "Category creator or house owner can update categories" on public."house_categories" as permissive for update to "authenticated"
  using (((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = house_categories.house_id) AND (h.created_by = auth.uid()))))))
  with check (is_house_member(house_id));

drop policy if exists "House members can create categories" on public."house_categories";
create policy "House members can create categories" on public."house_categories" as permissive for insert to "authenticated"
  with check ((is_house_member(house_id) AND (created_by = auth.uid())));

drop policy if exists "House members can view categories" on public."house_categories";
create policy "House members can view categories" on public."house_categories" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "House creators can add members" on public."house_members";
create policy "House creators can add members" on public."house_members" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = house_members.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House creators can view house members" on public."house_members";
create policy "House creators can view house members" on public."house_members" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = house_members.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House members can view members" on public."house_members";
create policy "House members can view members" on public."house_members" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "House owners can delete placeholder members" on public."house_members";
create policy "House owners can delete placeholder members" on public."house_members" as permissive for delete to "authenticated"
  using (((user_id IS NULL) AND (role <> 'owner'::text) AND (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = house_members.house_id) AND (h.created_by = auth.uid()))))));

drop policy if exists "House owners can update placeholder members" on public."house_members";
create policy "House owners can update placeholder members" on public."house_members" as permissive for update to "authenticated"
  using (((user_id IS NULL) AND (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = house_members.house_id) AND (h.created_by = auth.uid()))))))
  with check (((user_id IS NULL) AND (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = house_members.house_id) AND (h.created_by = auth.uid()))))));

drop policy if exists "Members can leave house" on public."house_members";
create policy "Members can leave house" on public."house_members" as permissive for update to "authenticated"
  using (((user_id = auth.uid()) AND (role <> 'owner'::text)))
  with check (((user_id IS NULL) AND (role <> 'owner'::text)));

drop policy if exists "Members can update own house member profile" on public."house_members";
create policy "Members can update own house member profile" on public."house_members" as permissive for update to "authenticated"
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check ((user_id = ( SELECT auth.uid() AS uid)));

drop policy if exists "Authenticated users can create houses" on public."houses";
create policy "Authenticated users can create houses" on public."houses" as permissive for insert to "authenticated"
  with check ((( SELECT auth.uid() AS uid) = created_by));

drop policy if exists "House creators can delete their houses" on public."houses";
create policy "House creators can delete their houses" on public."houses" as permissive for delete to "authenticated"
  using ((created_by = auth.uid()));

drop policy if exists "House creators can update their houses" on public."houses";
create policy "House creators can update their houses" on public."houses" as permissive for update to "authenticated"
  using ((created_by = ( SELECT auth.uid() AS uid)));

drop policy if exists "House creators can view their houses" on public."houses";
create policy "House creators can view their houses" on public."houses" as permissive for select to "authenticated"
  using ((created_by = ( SELECT auth.uid() AS uid)));

drop policy if exists "House members can view houses" on public."houses";
create policy "House members can view houses" on public."houses" as permissive for select to "authenticated"
  using (((created_by = ( SELECT auth.uid() AS uid)) OR is_house_member(id)));

drop policy if exists "House members can view payment methods" on public."member_payment_methods";
create policy "House members can view payment methods" on public."member_payment_methods" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM house_members hm
  WHERE ((hm.id = member_payment_methods.house_member_id) AND is_house_member(hm.house_id)))));

drop policy if exists "Members can create own payment method" on public."member_payment_methods";
create policy "Members can create own payment method" on public."member_payment_methods" as permissive for insert to "authenticated"
  with check (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM house_members hm
  WHERE ((hm.id = member_payment_methods.house_member_id) AND (hm.user_id = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "Members can delete own payment method" on public."member_payment_methods";
create policy "Members can delete own payment method" on public."member_payment_methods" as permissive for delete to "authenticated"
  using ((created_by = ( SELECT auth.uid() AS uid)));

drop policy if exists "Members can update own payment method" on public."member_payment_methods";
create policy "Members can update own payment method" on public."member_payment_methods" as permissive for update to "authenticated"
  using ((created_by = auth.uid()))
  with check (((created_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM house_members hm
  WHERE ((hm.id = member_payment_methods.house_member_id) AND (hm.user_id = auth.uid()))))));

drop policy if exists "Users can create own profile" on public."profiles";
create policy "Users can create own profile" on public."profiles" as permissive for insert to "authenticated"
  with check ((( SELECT auth.uid() AS uid) = id));

drop policy if exists "Users can update own profile" on public."profiles";
create policy "Users can update own profile" on public."profiles" as permissive for update to "authenticated"
  using ((( SELECT auth.uid() AS uid) = id))
  with check ((( SELECT auth.uid() AS uid) = id));

drop policy if exists "Users can view own profile" on public."profiles";
create policy "Users can view own profile" on public."profiles" as permissive for select to "authenticated"
  using ((( SELECT auth.uid() AS uid) = id));

drop policy if exists "Users can view profiles in shared houses" on public."profiles";
create policy "Users can view profiles in shared houses" on public."profiles" as permissive for select to "authenticated"
  using (shares_house_with_user(id));

drop policy if exists "Users can insert own OCR usage" on public."receipt_ocr_usage";
create policy "Users can insert own OCR usage" on public."receipt_ocr_usage" as permissive for insert to "authenticated"
  with check ((auth.uid() = user_id));

drop policy if exists "Users can read own OCR usage" on public."receipt_ocr_usage";
create policy "Users can read own OCR usage" on public."receipt_ocr_usage" as permissive for select to "authenticated"
  using ((auth.uid() = user_id));

drop policy if exists "House members can create recurring bill splits" on public."recurring_bill_splits";
create policy "House members can create recurring bill splits" on public."recurring_bill_splits" as permissive for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM recurring_bills rb
  WHERE ((rb.id = recurring_bill_splits.recurring_bill_id) AND (rb.created_by = auth.uid()) AND is_house_member(rb.house_id)))));

drop policy if exists "House members can view recurring bill splits" on public."recurring_bill_splits";
create policy "House members can view recurring bill splits" on public."recurring_bill_splits" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM recurring_bills rb
  WHERE ((rb.id = recurring_bill_splits.recurring_bill_id) AND is_house_member(rb.house_id)))));

drop policy if exists "Recurring bill creators can delete splits" on public."recurring_bill_splits";
create policy "Recurring bill creators can delete splits" on public."recurring_bill_splits" as permissive for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (recurring_bills rb
     JOIN houses h ON ((h.id = rb.house_id)))
  WHERE ((rb.id = recurring_bill_splits.recurring_bill_id) AND ((rb.created_by = auth.uid()) OR (h.created_by = auth.uid()))))));

drop policy if exists "Recurring bill creators can update splits" on public."recurring_bill_splits";
create policy "Recurring bill creators can update splits" on public."recurring_bill_splits" as permissive for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM (recurring_bills rb
     JOIN houses h ON ((h.id = rb.house_id)))
  WHERE ((rb.id = recurring_bill_splits.recurring_bill_id) AND ((rb.created_by = auth.uid()) OR (h.created_by = auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM (recurring_bills rb
     JOIN houses h ON ((h.id = rb.house_id)))
  WHERE ((rb.id = recurring_bill_splits.recurring_bill_id) AND ((rb.created_by = auth.uid()) OR (h.created_by = auth.uid()))))));

drop policy if exists "Creators or house owners can delete recurring bills" on public."recurring_bills";
create policy "Creators or house owners can delete recurring bills" on public."recurring_bills" as permissive for delete to "authenticated"
  using ((is_house_member(house_id) AND ((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = recurring_bills.house_id) AND (h.created_by = auth.uid())))))));

drop policy if exists "Creators or house owners can update recurring bills" on public."recurring_bills";
create policy "Creators or house owners can update recurring bills" on public."recurring_bills" as permissive for update to "authenticated"
  using ((is_house_member(house_id) AND ((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = recurring_bills.house_id) AND (h.created_by = auth.uid())))))))
  with check ((is_house_member(house_id) AND ((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM houses h
  WHERE ((h.id = recurring_bills.house_id) AND (h.created_by = auth.uid())))))));

drop policy if exists "House members can create recurring bills" on public."recurring_bills";
create policy "House members can create recurring bills" on public."recurring_bills" as permissive for insert to "authenticated"
  with check (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (created_by = ( SELECT auth.uid() AS uid)) AND is_house_member(house_id)));

drop policy if exists "House members can view recurring bills" on public."recurring_bills";
create policy "House members can view recurring bills" on public."recurring_bills" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "Users can create own reminder snoozes" on public."reminder_snoozes";
create policy "Users can create own reminder snoozes" on public."reminder_snoozes" as permissive for insert to "authenticated"
  with check (((user_id = auth.uid()) AND is_house_member(house_id)));

drop policy if exists "Users can delete own reminder snoozes" on public."reminder_snoozes";
create policy "Users can delete own reminder snoozes" on public."reminder_snoozes" as permissive for delete to "authenticated"
  using ((user_id = auth.uid()));

drop policy if exists "Users can update own reminder snoozes" on public."reminder_snoozes";
create policy "Users can update own reminder snoozes" on public."reminder_snoozes" as permissive for update to "authenticated"
  using ((user_id = auth.uid()))
  with check (((user_id = auth.uid()) AND is_house_member(house_id)));

drop policy if exists "Users can view own reminder snoozes" on public."reminder_snoozes";
create policy "Users can view own reminder snoozes" on public."reminder_snoozes" as permissive for select to "authenticated"
  using ((user_id = auth.uid()));

drop policy if exists "House creators can create settlements" on public."settlements";
create policy "House creators can create settlements" on public."settlements" as permissive for insert to "authenticated"
  with check (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = settlements.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "House creators can view settlements" on public."settlements";
create policy "House creators can view settlements" on public."settlements" as permissive for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM houses
  WHERE ((houses.id = settlements.house_id) AND (houses.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "House members can create settlements" on public."settlements";
create policy "House members can create settlements" on public."settlements" as permissive for insert to "authenticated"
  with check (((created_by = ( SELECT auth.uid() AS uid)) AND is_house_member(house_id)));

drop policy if exists "House members can view settlements" on public."settlements";
create policy "House members can view settlements" on public."settlements" as permissive for select to "authenticated"
  using (is_house_member(house_id));

drop policy if exists "Payment creators can delete own settlements" on public."settlements";
create policy "Payment creators can delete own settlements" on public."settlements" as permissive for delete to "authenticated"
  using (((created_by = ( SELECT auth.uid() AS uid)) OR (house_id IN ( SELECT h.id
   FROM houses h
  WHERE (h.created_by = ( SELECT auth.uid() AS uid))))));

drop policy if exists "Payment receivers can confirm or reject settlements" on public."settlements";
create policy "Payment receivers can confirm or reject settlements" on public."settlements" as permissive for update to "authenticated"
  using (((status = 'pending'::text) AND (EXISTS ( SELECT 1
   FROM house_members hm
  WHERE ((hm.id = settlements.to_member) AND (hm.house_id = settlements.house_id) AND (hm.user_id = auth.uid()))))))
  with check (((status = ANY (ARRAY['confirmed'::text, 'rejected'::text])) AND (EXISTS ( SELECT 1
   FROM house_members hm
  WHERE ((hm.id = settlements.to_member) AND (hm.house_id = settlements.house_id) AND (hm.user_id = auth.uid()))))));


-- ============================================================
-- GRANTS (tables and functions, API roles only)
-- ============================================================

revoke all on table public."audit_logs" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."audit_logs" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."audit_logs" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."audit_logs" to service_role;
revoke all on table public."expense_comments" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_comments" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_comments" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_comments" to service_role;
revoke all on table public."expense_item_splits" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_item_splits" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_item_splits" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_item_splits" to service_role;
revoke all on table public."expense_items" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_items" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_items" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_items" to service_role;
revoke all on table public."expense_splits" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_splits" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_splits" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expense_splits" to service_role;
revoke all on table public."expenses" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expenses" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expenses" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."expenses" to service_role;
revoke all on table public."grocery_item_members" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_item_members" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_item_members" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_item_members" to service_role;
revoke all on table public."grocery_items" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_items" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_items" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_items" to service_role;
revoke all on table public."grocery_run_members" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_run_members" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_run_members" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_run_members" to service_role;
revoke all on table public."grocery_runs" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_runs" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_runs" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."grocery_runs" to service_role;
revoke all on table public."house_categories" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_categories" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_categories" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_categories" to service_role;
revoke all on table public."house_members" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_members" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_members" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."house_members" to service_role;
revoke all on table public."houses" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."houses" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."houses" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."houses" to service_role;
revoke all on table public."member_payment_methods" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."member_payment_methods" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."member_payment_methods" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."member_payment_methods" to service_role;
revoke all on table public."profiles" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."profiles" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."profiles" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."profiles" to service_role;
revoke all on table public."receipt_ocr_usage" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."receipt_ocr_usage" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."receipt_ocr_usage" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."receipt_ocr_usage" to service_role;
revoke all on table public."recurring_bill_splits" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bill_splits" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bill_splits" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bill_splits" to service_role;
revoke all on table public."recurring_bills" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bills" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bills" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."recurring_bills" to service_role;
revoke all on table public."reminder_snoozes" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."reminder_snoozes" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."reminder_snoozes" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."reminder_snoozes" to service_role;
revoke all on table public."settlements" from public, anon, authenticated, service_role;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."settlements" to anon;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."settlements" to authenticated;
grant insert, select, update, delete, truncate, references, trigger, maintain on table public."settlements" to service_role;
revoke all on function public."claim_house_member"(target_member_id uuid, lookup_code text) from public, anon, authenticated, service_role;
grant execute on function public."claim_house_member"(target_member_id uuid, lookup_code text) to authenticated;
grant execute on function public."claim_house_member"(target_member_id uuid, lookup_code text) to service_role;
revoke all on function public."delete_house_completely"(p_house_id uuid) from public, anon, authenticated, service_role;
grant execute on function public."delete_house_completely"(p_house_id uuid) to authenticated;
grant execute on function public."delete_house_completely"(p_house_id uuid) to service_role;
revoke all on function public."get_house_by_invite_code"(lookup_code text) from public, anon, authenticated, service_role;
grant execute on function public."get_house_by_invite_code"(lookup_code text) to authenticated;
grant execute on function public."get_house_by_invite_code"(lookup_code text) to service_role;
revoke all on function public."get_unclaimed_house_members"(lookup_house_id uuid, lookup_code text) from public, anon, authenticated, service_role;
grant execute on function public."get_unclaimed_house_members"(lookup_house_id uuid, lookup_code text) to authenticated;
grant execute on function public."get_unclaimed_house_members"(lookup_house_id uuid, lookup_code text) to service_role;
revoke all on function public."house_member_belongs_to_house"(p_member_id uuid, p_house_id uuid) from public, anon, authenticated, service_role;
grant execute on function public."house_member_belongs_to_house"(p_member_id uuid, p_house_id uuid) to authenticated;
grant execute on function public."house_member_belongs_to_house"(p_member_id uuid, p_house_id uuid) to service_role;
revoke all on function public."is_house_member"(check_house_id uuid) from public, anon, authenticated, service_role;
grant execute on function public."is_house_member"(check_house_id uuid) to authenticated;
grant execute on function public."is_house_member"(check_house_id uuid) to service_role;
revoke all on function public."replace_expense_structure"(p_expense_id uuid, p_house_id uuid, p_title text, p_amount numeric, p_category text, p_paid_by uuid, p_is_itemized boolean, p_itemized_adjustment numeric, p_expense_date date, p_notes text, p_receipt_url text, p_balance_group text, p_split_rows jsonb, p_item_rows jsonb) from public, anon, authenticated, service_role;
grant execute on function public."replace_expense_structure"(p_expense_id uuid, p_house_id uuid, p_title text, p_amount numeric, p_category text, p_paid_by uuid, p_is_itemized boolean, p_itemized_adjustment numeric, p_expense_date date, p_notes text, p_receipt_url text, p_balance_group text, p_split_rows jsonb, p_item_rows jsonb) to authenticated;
grant execute on function public."replace_expense_structure"(p_expense_id uuid, p_house_id uuid, p_title text, p_amount numeric, p_category text, p_paid_by uuid, p_is_itemized boolean, p_itemized_adjustment numeric, p_expense_date date, p_notes text, p_receipt_url text, p_balance_group text, p_split_rows jsonb, p_item_rows jsonb) to service_role;
revoke all on function public."replace_recurring_bill_structure"(p_bill_id uuid, p_house_id uuid, p_title text, p_category text, p_amount numeric, p_paid_by uuid, p_frequency text, p_next_due_date date, p_notes text, p_split_method text, p_split_rows jsonb) from public, anon, authenticated, service_role;
grant execute on function public."replace_recurring_bill_structure"(p_bill_id uuid, p_house_id uuid, p_title text, p_category text, p_amount numeric, p_paid_by uuid, p_frequency text, p_next_due_date date, p_notes text, p_split_method text, p_split_rows jsonb) to authenticated;
grant execute on function public."replace_recurring_bill_structure"(p_bill_id uuid, p_house_id uuid, p_title text, p_category text, p_amount numeric, p_paid_by uuid, p_frequency text, p_next_due_date date, p_notes text, p_split_method text, p_split_rows jsonb) to service_role;
revoke all on function public."set_updated_at"() from public, anon, authenticated, service_role;
grant execute on function public."set_updated_at"() to anon;
grant execute on function public."set_updated_at"() to authenticated;
grant execute on function public."set_updated_at"() to service_role;
grant execute on function public."set_updated_at"() to public;
revoke all on function public."shares_house_with_user"(target_user_id uuid) from public, anon, authenticated, service_role;
grant execute on function public."shares_house_with_user"(target_user_id uuid) to authenticated;
grant execute on function public."shares_house_with_user"(target_user_id uuid) to service_role;
revoke all on function public."validate_expense_comment_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_expense_comment_house"() to authenticated;
grant execute on function public."validate_expense_comment_house"() to service_role;
revoke all on function public."validate_expense_house_integrity"() from public, anon, authenticated, service_role;
grant execute on function public."validate_expense_house_integrity"() to authenticated;
grant execute on function public."validate_expense_house_integrity"() to service_role;
revoke all on function public."validate_expense_item_split_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_expense_item_split_house"() to authenticated;
grant execute on function public."validate_expense_item_split_house"() to service_role;
revoke all on function public."validate_expense_recurring_bill_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_expense_recurring_bill_house"() to authenticated;
grant execute on function public."validate_expense_recurring_bill_house"() to service_role;
revoke all on function public."validate_expense_split_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_expense_split_house"() to authenticated;
grant execute on function public."validate_expense_split_house"() to service_role;
revoke all on function public."validate_grocery_item_member_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_grocery_item_member_house"() to authenticated;
grant execute on function public."validate_grocery_item_member_house"() to service_role;
revoke all on function public."validate_grocery_run_expense_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_grocery_run_expense_house"() to authenticated;
grant execute on function public."validate_grocery_run_expense_house"() to service_role;
revoke all on function public."validate_grocery_run_member_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_grocery_run_member_house"() to authenticated;
grant execute on function public."validate_grocery_run_member_house"() to service_role;
revoke all on function public."validate_recurring_bill_house_integrity"() from public, anon, authenticated, service_role;
grant execute on function public."validate_recurring_bill_house_integrity"() to authenticated;
grant execute on function public."validate_recurring_bill_house_integrity"() to service_role;
revoke all on function public."validate_recurring_bill_split_house"() from public, anon, authenticated, service_role;
grant execute on function public."validate_recurring_bill_split_house"() to authenticated;
grant execute on function public."validate_recurring_bill_split_house"() to service_role;
revoke all on function public."validate_settlement_confirmation_update"() from public, anon, authenticated, service_role;
grant execute on function public."validate_settlement_confirmation_update"() to authenticated;
grant execute on function public."validate_settlement_confirmation_update"() to service_role;
revoke all on function public."validate_settlement_house_integrity"() from public, anon, authenticated, service_role;
grant execute on function public."validate_settlement_house_integrity"() to authenticated;
grant execute on function public."validate_settlement_house_integrity"() to service_role;

-- ============================================================
-- STORAGE BUCKETS (configuration rows only; no objects)
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, null, null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, null, null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qrs', 'payment-qrs', false, null, null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, null, null)
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;


-- ============================================================
-- POLICIES (storage.objects)
-- ============================================================

drop policy if exists "House members can delete payment proofs" on storage."objects";
create policy "House members can delete payment proofs" on storage."objects" as permissive for delete to "authenticated"
  using (((bucket_id = 'payment-proofs'::text) AND is_house_member(((storage.foldername(name))[1])::uuid)));

drop policy if exists "House members can delete receipts" on storage."objects";
create policy "House members can delete receipts" on storage."objects" as permissive for delete to "authenticated"
  using (((bucket_id = 'receipts'::text) AND is_house_member(((storage.foldername(name))[1])::uuid)));

drop policy if exists "House members can read avatars" on storage."objects";
create policy "House members can read avatars" on storage."objects" as permissive for select to "authenticated"
  using (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR shares_house_with_user(((storage.foldername(name))[1])::uuid))));

drop policy if exists "House members can read payment proofs" on storage."objects";
create policy "House members can read payment proofs" on storage."objects" as permissive for select to "authenticated"
  using (((bucket_id = 'payment-proofs'::text) AND is_house_member(((storage.foldername(name))[1])::uuid)));

drop policy if exists "House members can read receipts" on storage."objects";
create policy "House members can read receipts" on storage."objects" as permissive for select to "authenticated"
  using (((bucket_id = 'receipts'::text) AND is_house_member(((storage.foldername(name))[1])::uuid)));

drop policy if exists "House members can upload own receipts" on storage."objects";
create policy "House members can upload own receipts" on storage."objects" as permissive for insert to "authenticated"
  with check (((bucket_id = 'receipts'::text) AND is_house_member(((storage.foldername(name))[1])::uuid) AND ((storage.foldername(name))[2] = (auth.uid())::text)));

drop policy if exists "House members can upload payment proofs" on storage."objects";
create policy "House members can upload payment proofs" on storage."objects" as permissive for insert to "authenticated"
  with check (((bucket_id = 'payment-proofs'::text) AND is_house_member(((storage.foldername(name))[1])::uuid)));

drop policy if exists "House members can view payment QR" on storage."objects";
create policy "House members can view payment QR" on storage."objects" as permissive for select to "authenticated"
  using (((bucket_id = 'payment-qrs'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR shares_house_with_user(((storage.foldername(name))[1])::uuid))));

drop policy if exists "Users can delete own avatar" on storage."objects";
create policy "Users can delete own avatar" on storage."objects" as permissive for delete to "authenticated"
  using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

drop policy if exists "Users can delete own payment QR" on storage."objects";
create policy "Users can delete own payment QR" on storage."objects" as permissive for delete to "authenticated"
  using (((bucket_id = 'payment-qrs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

drop policy if exists "Users can upload own avatar" on storage."objects";
create policy "Users can upload own avatar" on storage."objects" as permissive for insert to "authenticated"
  with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

drop policy if exists "Users can upload own payment QR" on storage."objects";
create policy "Users can upload own payment QR" on storage."objects" as permissive for insert to "authenticated"
  with check (((bucket_id = 'payment-qrs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

