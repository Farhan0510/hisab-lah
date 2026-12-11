-- ============================================================
-- RATE LIMITING
--
-- Security audit #6: no limits on paid OCR, invite-code lookups,
-- exports, uploads or other abusable actions.
--
-- rate_limit_rules   limits per bucket/scope/window (edit with SQL;
--                    staging can lower them for testing)
-- rate_limits        fixed-window counters, one row per
--                    (key, window_start); expired rows are pruned
--                    opportunistically (~1% of consuming calls)
--
-- consume_rate_limit(bucket, ip)   app-facing RPC (authenticated only).
--   The user is always auth.uid() and limits always come from
--   rate_limit_rules, so callers cannot spend other users' budgets or
--   raise their own. All rules of a bucket are applied all-or-nothing:
--   if any is exhausted nothing is incremented.
--
-- Invite lookups/claims are limited inside the invite RPCs themselves
-- (failed attempts per user), because those RPCs are callable directly
-- through the API and app-side checks alone could be bypassed.
-- Blocked invite RPCs raise SQLSTATE PT429 (PostgREST -> HTTP 429).
-- ============================================================

create table if not exists public.rate_limit_rules (
  bucket text not null,
  scope text not null
    check (scope in ('user', 'ip', 'global')),
  max_hits integer not null
    check (max_hits > 0),
  window_seconds integer not null
    check (window_seconds > 0),
  primary key (bucket, scope, window_seconds)
);

create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  expires_at timestamptz not null,
  primary key (key, window_start)
);

create index if not exists rate_limits_expires_at_idx
on public.rate_limits (expires_at);

alter table public.rate_limit_rules enable row level security;
alter table public.rate_limits enable row level security;

-- No policies: only the SECURITY DEFINER functions below touch these.
revoke all on table public.rate_limit_rules from public, anon, authenticated;
revoke all on table public.rate_limits from public, anon, authenticated;

insert into public.rate_limit_rules
  (bucket, scope, max_hits, window_seconds)
values
  ('ocr', 'user', 20, 3600),
  ('ocr', 'user', 60, 86400),
  ('ocr', 'global', 500, 86400),
  ('invite_miss', 'user', 10, 900),
  ('invite', 'ip', 30, 900),
  ('export', 'user', 10, 3600),
  ('upload', 'user', 60, 3600),
  ('house_create', 'user', 10, 3600),
  ('member_add', 'user', 30, 3600),
  ('comment', 'user', 30, 600),
  ('password_change', 'user', 5, 3600)
on conflict (bucket, scope, window_seconds) do nothing;


-- ------------------------------------------------------------
-- Internal: apply (p_consume) or just check every rule of a bucket.
-- Returns 0 when allowed, otherwise seconds until the blocking
-- window resets. Not executable by API roles.
-- ------------------------------------------------------------
create or replace function public.rate_limit_apply(
  p_bucket text,
  p_user uuid,
  p_ip text,
  p_consume boolean
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r record;
  v_subject text;
  v_key text;
  v_start timestamptz;
  v_end timestamptz;
  v_hits integer;
  v_retry integer := 0;
begin
  begin
    for r in
      select
        rule.scope,
        rule.max_hits,
        rule.window_seconds
      from public.rate_limit_rules rule
      where rule.bucket = p_bucket
      order by rule.window_seconds, rule.scope
    loop
      v_subject := case r.scope
        when 'user' then p_user::text
        when 'ip' then nullif(left(btrim(coalesce(p_ip, '')), 64), '')
        else '*'
      end;

      continue when v_subject is null;

      v_key := p_bucket || ':' || r.scope || ':' || v_subject
        || ':' || r.window_seconds;

      v_start := to_timestamp(
        floor(extract(epoch from now()) / r.window_seconds)
          * r.window_seconds
      );

      v_end := v_start + make_interval(secs => r.window_seconds);

      if p_consume then
        insert into public.rate_limits as rl
          (key, window_start, hits, expires_at)
        values
          (v_key, v_start, 1, v_end)
        on conflict (key, window_start) do update
          set hits = rl.hits + 1
          where rl.hits < r.max_hits
        returning rl.hits into v_hits;

        if not found then
          v_retry := ceil(extract(epoch from (v_end - now())))::integer;
          raise exception using errcode = 'RLBLK';
        end if;
      else
        select rl.hits
        into v_hits
        from public.rate_limits rl
        where rl.key = v_key
          and rl.window_start = v_start;

        if coalesce(v_hits, 0) >= r.max_hits then
          v_retry := ceil(extract(epoch from (v_end - now())))::integer;
          raise exception using errcode = 'RLBLK';
        end if;
      end if;
    end loop;
  exception
    when sqlstate 'RLBLK' then
      -- Increments made earlier in this block are rolled back.
      return greatest(v_retry, 1);
  end;

  if p_consume and random() < 0.01 then
    delete from public.rate_limits
    where expires_at < now();
  end if;

  return 0;
end;
$function$;

revoke all on function public.rate_limit_apply(text, uuid, text, boolean)
from public, anon, authenticated;


-- ------------------------------------------------------------
-- App-facing: consume one hit of p_bucket for the current user
-- (and p_ip for 'ip' rules). Buckets with no rules are allowed.
-- ------------------------------------------------------------
create or replace function public.consume_rate_limit(
  p_bucket text,
  p_ip text default null
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_retry integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  v_retry := public.rate_limit_apply(p_bucket, v_uid, p_ip, true);

  return query select v_retry = 0, v_retry;
end;
$function$;

revoke all on function public.consume_rate_limit(text, text)
from public, anon, authenticated;

grant execute on function public.consume_rate_limit(text, text)
to authenticated;


-- ------------------------------------------------------------
-- Invite RPCs: block users with too many failed lookups/claims,
-- and count each miss. Same signatures, so existing grants stay.
-- ------------------------------------------------------------
create or replace function public.get_house_by_invite_code(lookup_code text)
returns table (id uuid, name text, invite_code text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_retry integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  v_retry := public.rate_limit_apply('invite_miss', auth.uid(), null, false);

  if v_retry > 0 then
    raise exception using
      errcode = 'PT429',
      message = format(
        'Too many invite attempts. Try again in %s min.',
        ceil(v_retry / 60.0)
      );
  end if;

  return query
  select
    h.id,
    h.name,
    h.invite_code
  from public.houses h
  where upper(h.invite_code) = upper(trim(lookup_code))
  limit 1;

  if not found then
    perform public.rate_limit_apply('invite_miss', auth.uid(), null, true);
  end if;
end;
$function$;

create or replace function public.get_unclaimed_house_members(
  lookup_house_id uuid,
  lookup_code text
)
returns table (id uuid, display_name text, role text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_retry integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  v_retry := public.rate_limit_apply('invite_miss', auth.uid(), null, false);

  if v_retry > 0 then
    raise exception using
      errcode = 'PT429',
      message = format(
        'Too many invite attempts. Try again in %s min.',
        ceil(v_retry / 60.0)
      );
  end if;

  if not exists (
    select 1
    from public.houses h
    where h.id = lookup_house_id
      and upper(h.invite_code) = upper(trim(lookup_code))
  ) then
    raise exception 'Invalid house invite';
  end if;

  return query
  select
    hm.id,
    hm.display_name,
    hm.role
  from public.house_members hm
  where hm.house_id = lookup_house_id
    and hm.user_id is null
    and hm.role <> 'owner'
  order by hm.created_at;
end;
$function$;

-- An invalid code/member now returns NULL (and counts as a miss)
-- instead of raising, because raising would roll back the counter.
create or replace function public.claim_house_member(
  target_member_id uuid,
  lookup_code text
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  current_user_id uuid;
  target_house_id uuid;
  existing_member_id uuid;
  v_retry integer;
begin
  current_user_id := auth.uid();

  if current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_retry := public.rate_limit_apply('invite_miss', current_user_id, null, false);

  if v_retry > 0 then
    raise exception using
      errcode = 'PT429',
      message = format(
        'Too many invite attempts. Try again in %s min.',
        ceil(v_retry / 60.0)
      );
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
    perform public.rate_limit_apply('invite_miss', current_user_id, null, true);
    return null;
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
