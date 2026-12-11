-- ============================================================
-- RATE LIMIT TESTING — STAGING ONLY. Never run sections 1/3 in prod.
-- Run each section separately in the Supabase SQL editor.
-- ============================================================


-- ------------------------------------------------------------
-- 1. LOWER LIMITS (so each limit trips after 2–3 tries)
-- ------------------------------------------------------------
update public.rate_limit_rules set max_hits = 2
where (bucket, scope, window_seconds) in (
  ('ocr', 'user', 3600),
  ('invite_miss', 'user', 900),
  ('export', 'user', 3600),
  ('upload', 'user', 3600),
  ('house_create', 'user', 3600),
  ('member_add', 'user', 3600),
  ('comment', 'user', 600),
  ('password_change', 'user', 3600)
);

update public.rate_limit_rules set max_hits = 3
where (bucket, scope, window_seconds) = ('ocr', 'user', 86400);

update public.rate_limit_rules set max_hits = 4
where (bucket, scope, window_seconds) in (
  ('invite', 'ip', 900),
  ('ocr', 'global', 86400)
);


-- ------------------------------------------------------------
-- 2. VIEW CURRENT COUNTERS AND RULES
-- ------------------------------------------------------------
select
  rl.key,
  rl.hits,
  rule.max_hits,
  rl.hits >= rule.max_hits as exhausted,
  rl.window_start,
  rl.expires_at,
  greatest(0, ceil(extract(epoch from rl.expires_at - now())))::int
    as resets_in_seconds,
  p.display_name
from public.rate_limits rl
left join public.rate_limit_rules rule
  on rule.bucket = split_part(rl.key, ':', 1)
 and rule.scope = split_part(rl.key, ':', 2)
 -- last segment; IPv6 subjects contain ':' themselves
 and rule.window_seconds = substring(rl.key from ':(\d+)$')::int
left join public.profiles p
  on split_part(rl.key, ':', 2) = 'user'
 and p.id::text = split_part(rl.key, ':', 3)
where rl.expires_at > now()
order by rl.key, rl.window_start desc;

select * from public.rate_limit_rules order by bucket, scope, window_seconds;


-- ------------------------------------------------------------
-- 3. RESET COUNTERS (unblock yourself between tests)
-- ------------------------------------------------------------
delete from public.rate_limits;
-- or only one bucket:
-- delete from public.rate_limits where key like 'ocr:%';


-- ------------------------------------------------------------
-- 4. RESTORE PRODUCTION DEFAULTS (same as the migration)
-- ------------------------------------------------------------
update public.rate_limit_rules r
set max_hits = d.max_hits
from (values
  ('ocr', 'user', 3600, 20),
  ('ocr', 'user', 86400, 60),
  ('ocr', 'global', 86400, 500),
  ('invite_miss', 'user', 900, 10),
  ('invite', 'ip', 900, 30),
  ('export', 'user', 3600, 10),
  ('upload', 'user', 3600, 60),
  ('house_create', 'user', 3600, 10),
  ('member_add', 'user', 3600, 30),
  ('comment', 'user', 600, 30),
  ('password_change', 'user', 3600, 5)
) as d (bucket, scope, window_seconds, max_hits)
where r.bucket = d.bucket
  and r.scope = d.scope
  and r.window_seconds = d.window_seconds;

delete from public.rate_limits;
