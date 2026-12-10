-- ============================================================
-- LOCK HOUSE MEMBER UPDATES
--
-- Security audit #1 (critical): the "Members can update own house
-- member profile" policy let a user rewrite their own membership row,
-- including house_id (join any house by UUID) and role (become owner).
--
-- API callers (current_user = authenticated / anon) may now only change
-- display_name, or set their own user_id to null (leave the house).
-- Everything else is refused.
--
-- Writes that run as a privileged role are not restricted here:
--   - claim_house_member (SECURITY DEFINER) sets user_id on a placeholder
--   - delete_house_completely (SECURITY DEFINER)
--   - the auth.users FK action (ON DELETE SET NULL on user_id)
-- ============================================================

create or replace function public.validate_house_member_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin

  if current_user not in (
    'authenticated',
    'anon'
  ) then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception
      'House member identity cannot be changed.';
  end if;

  if new.house_id is distinct from old.house_id then
    raise exception
      'House member cannot be moved to another house.';
  end if;

  if new.role is distinct from old.role then
    raise exception
      'House member role cannot be changed.';
  end if;

  if new.user_id is distinct from old.user_id then

    -- Only allowed change: a member unlinking themselves (leaving).
    if not (
      old.user_id = auth.uid()
      and new.user_id is null
    ) then
      raise exception
        'House member account link cannot be changed.';
    end if;

  end if;

  return new;
end;
$function$;

revoke all
on function public.validate_house_member_update()
from public, anon, authenticated;

drop trigger if exists trg_validate_house_member_update
on public.house_members;

create trigger trg_validate_house_member_update
before update
on public.house_members
for each row
execute function public.validate_house_member_update();


-- ------------------------------------------------------------
-- Tighten the own-row policy as well, so the policy itself no
-- longer reads as "any column".
-- ------------------------------------------------------------

drop policy if exists
  "Members can update own house member profile"
on public.house_members;

create policy "Members can update own house member profile"
on public.house_members
as permissive
for update
to authenticated
using (
  user_id = (select auth.uid())
)
with check (
  user_id = (select auth.uid())
  and public.is_house_member(house_id)
);
