-- ============================================================
-- HOUSE MEMBERS: OWNERS MAY ONLY ADD PLACEHOLDERS OR THEMSELVES
--
-- Security audit #3 (high): "House creators can add members" let a
-- house owner insert a row for ANY user_id with ANY role. That made
-- shares_house_with_user() true for the victim, exposing their payment
-- QR codes, avatar and profile through storage/profile policies.
--
-- Allowed inserts (house creator only):
--   - the owner's own row:   user_id = auth.uid(), role = 'owner'
--     (createHouse; unique (house_id, user_id) prevents duplicates)
--   - a placeholder:         user_id is null,       role = 'member'
-- Real users join only by claiming a placeholder (claim_house_member).
-- ============================================================

drop policy if exists
  "House creators can add members"
on public.house_members;

create policy "House creators can add members"
on public.house_members
as permissive
for insert
to authenticated
with check (
  exists (
    select 1
    from public.houses h
    where h.id = house_members.house_id
      and h.created_by = (select auth.uid())
  )
  and (
    (
      user_id = (select auth.uid())
      and role = 'owner'
    )
    or (
      user_id is null
      and role = 'member'
    )
  )
);
