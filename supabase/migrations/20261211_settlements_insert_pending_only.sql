-- ============================================================
-- SETTLEMENTS: NEW PAYMENTS MUST START PENDING
--
-- Security audit #2 (critical): the insert policies only checked
-- created_by and membership, and status defaulted to 'confirmed'.
-- A debtor could insert an already-confirmed payment through the API
-- and clear their debt without the receiver confirming it.
--
-- New payments must be 'pending' with no confirmation/rejection
-- metadata; only the receiver can confirm or reject them afterwards
-- (existing update policy + validate_settlement_confirmation_update).
-- ============================================================

alter table public.settlements
alter column status
set default 'pending';


-- Permissive policies are OR'ed, so the owner-only insert policy must go
-- too: house owners are members and are covered by the policy below.
drop policy if exists
  "House creators can create settlements"
on public.settlements;

drop policy if exists
  "House members can create settlements"
on public.settlements;

create policy "House members can create settlements"
on public.settlements
as permissive
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and public.is_house_member(house_id)
  and status = 'pending'
  and confirmed_by is null
  and confirmed_at is null
  and rejected_by is null
  and rejected_at is null
);
