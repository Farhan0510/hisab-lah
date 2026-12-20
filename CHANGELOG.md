# Changelog

## Unreleased

### Changed
- All `window.confirm` / `window.alert` calls replaced by one in-app `ConfirmDialog` (`components/confirm-dialog.tsx`, native `<dialog>`: focus trap, Esc, backdrop tap, danger variant); roommate removal errors show inline instead of an alert.
- Activity and "No payments yet" empty states now have a primary action.

### Fixed
- "Minified React error #441" when removing a roommate (and the same failure mode in leave/delete house, regenerate invite code, pause/delete recurring bill, add roommate): server actions threw for expected failures, and production builds redact thrown messages. They now return `{ error }` and each caller shows it inline.
- Confirm dialogs opened through `useConfirm` closed instantly on confirm, so a fast second tap fell through to whatever was underneath (e.g. the recurring edit form's Save). `confirm(options, run)` now keeps the dialog open, disabled, until the action finishes.
- Double submit: 21 submit buttons in server-rendered forms (login, signup, password reset, create house, add roommate, grocery run/item forms and actions, reminder snooze, settlement confirm/reject, category/comment/payment-method deletes, recurring "create expense now") now disable immediately and show a pending label via the shared `SubmitButton`; recurring pause/delete and roommate removal are disabled while running.

### Removed
- Migration `20261217_drop_old_rpc_signatures.sql` drops the pre-multi-currency overloads of `replace_expense_structure` and `replace_recurring_bill_structure` (apply only after the multi-currency app is deployed).

### Changed
- Debts are now direct pairwise by default ("who paid for you" is who you owe, net of confirmed payments between the same two people); the old house-wide simplification is an owner-only setting (`houses.simplify_debts`, migration `20261216_simplify_debts.sql`). Per-person totals are identical in both modes, and big bill / daily cards show a per-pair breakdown in direct mode.
- Pay page caps the amount at what you still owe (minus pending payments), suggests the full remaining debt and shows a notice when nothing is owed.

### Added
- `npm test` (node:test) with balance tests: pair debts, net-total invariant across both modes, and a frozen copy of the pre-change simplification to prove it is unchanged.

### Fixed
- Settlement form no longer treats pending payments as confirmed when computing debts; they now only reduce the payable amount of their own pair.
- Security: house creation (10/hour), adding placeholder roommates (30/hour), expense comments (30/10 min) and password changes (5/hour) are rate limited; the add-roommate form now shows errors returned by the action instead of closing.
- Security: receipt, payment-proof, payment-QR and avatar uploads limited to 60/hour per user (checked only when a file is attached, before the upload).
- Security: CSV/ZIP export routes limited to 10/hour per user; blocked downloads return to the export page with a banner (429 JSON for non-navigation requests).
- Security: invite join page and claim are limited to 30 attempts per IP per 15 min with a friendly "Too many attempts" card; new-house invite codes now use `crypto.randomInt` (shared `lib/invite-code.ts`) instead of `Math.random`.
- Security: receipt OCR limited to 20/hour and 60/day per user plus 500/day globally via `lib/rate-limit.ts` (atomic, counted before the Vision call, fails closed); replaces the non-atomic `receipt_ocr_usage` count check.
- Security: Postgres rate limiter (`20261211_rate_limits.sql`: `rate_limit_rules`, `rate_limits`, `consume_rate_limit` RPC); invite RPCs block users after 10 failed code lookups/claims per 15 min (PT429), and an invalid claim returns NULL instead of raising.
- Security: per-request nonce Content-Security-Policy (proxy.ts, `lib/csp.ts`; all pages now render dynamically) plus X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS and COOP headers in `next.config.ts`.
- Security: upgraded `next` and `eslint-config-next` 16.3.1 → 16.5.1 (RCE, SSRF, cache-poisoning advisories) and applied `npm audit fix` to transitive deps (grpc-js, sharp, zod, brace-expansion, cross-spawn, …); `npm audit` reports 0 vulnerabilities.
- Security: house owners can only insert their own owner row or placeholder members, not arbitrary user_ids (`20261211_house_members_insert_scope.sql`).
- Security: new payments must be inserted as `pending` with no confirmation metadata, and `settlements.status` defaults to `pending` (`20261211_settlements_insert_pending_only.sql`).
- Security: members can no longer move their membership to another house, change their role or relink user_id (`20261211_lock_house_member_updates.sql` trigger + tightened own-row policy).

### Added
- Expense detail shows the original amount, currency and the saved exchange rate when they differ from the house currency; a small currency badge appears next to amounts in the expense list and home screen only for such expenses.
- CSV/ZIP exports include `Original Currency`, `Original Amount` and `FX Rate` next to the base amount (expenses), original item totals (expense items), and a `Currency` column for recurring bills and grocery items; amount headers now name the house currency instead of "(RM)".
- Grocery runs have a currency (chosen when creating or editing a draft run). Finishing a run in another currency asks for the exchange rate (auto-filled, overridable) and creates the itemized expense in the house currency, keeping the original currency, amounts and rate; per-item and per-roommate shares are converted with exact cent allocation.
- Recurring bills have their own currency. Creating an expense from a bill in another currency sends you to the expense form to confirm that day's exchange rate (auto-filled, overridable) instead of creating it silently; recurring totals are shown per currency and never added across currencies.
- Multi-currency expenses: the expense create/edit forms have a currency picker and an exchange-rate field (auto-filled from `/api/fx-rate`, overridable, required when the lookup fails) with a live converted preview. Splits, items and the expense amount are stored in the house currency; the original currency, amount and rate are kept. Editing keeps the stored rate, so old expenses are never re-rated; a total that converts to 0.00 is rejected while 0.00 item shares are allowed (`lib/expense-currency.ts`).
- House base currency: chosen when creating a house (default MYR) and changeable by the owner in Settings only while the house has no expenses, payments, recurring bills or grocery runs (checked in the action and enforced by a DB trigger).
- `/api/fx-rate` (auth-gated, `fx_rate` rate-limit bucket) backed by `lib/fx.ts`: server-side open.er-api.com lookup cached ~12h, any supported pair derived from one USD table; `lib/fx-client.ts` and `lib/fx-convert.ts` helpers (largest-remainder cent allocation).
- `lib/currency.ts`: single currency config list (MYR, BDT, INR) and deterministic `formatMoney`/`formatAmount` (explicit symbols, Latin digits, western or lakh grouping; no Intl, so no hydration drift).
- `supabase/scripts/rate_limits_staging.sql`: lower limits, view live counters, reset and restore defaults for testing rate limits on staging.
- `supabase/migrations/20261210_perf_indexes.sql`: indexes on audit_logs(house_id, created_at), expense_comments(expense_id, created_at), recurring_bills(house_id, next_due_date), expenses(house_id, expense_date, created_at).
- Loading skeletons (`loading.tsx`) for the dashboard and house routes, so navigation responds instantly and dynamic routes can prefetch.
- `supabase/migrations/20260101_baseline_schema.sql`: schema-only baseline (tables, FKs, indexes, triggers, RLS, policies, grants, buckets) generated from the production catalogs (applied to staging and verified identical to production); the hardening migration was not a full schema.
- Offline page (`/offline`) served by the service worker when a navigation fails.
- "New version available — Refresh" toast that activates the waiting service worker and reloads.
- Manifest `id`, `scope`, `lang` and `categories`.
- CLAUDE.md with commands, architecture and change-logging rules.
- CHANGELOG.md.

### Changed
- Every on-screen amount, form label, validation message and audit entry now uses the house base currency via `formatMoney` instead of a hardcoded "RM" (no behaviour change for MYR houses; amounts of 1,000 and up now show thousands separators, e.g. RM 1,234.56). CSV/ZIP export headers follow in a later step.
- Rate-limit messages read "Too many receipt scans. Try again in N min."; blocked OCR requests are logged server-side.
- Receipt OCR client/parser and image preparation are imported only when a receipt is picked in the new-expense form.
- Google sign-in loads supabase-js on demand (warmed on hover/focus): /login and /signup first-load JS 200 KB → 136 KB gz.
- Avatar URLs are signed in one `createSignedUrls` request per page and reused per viewer (2h expiry, reused while ≥1h remains) so the browser caches avatar images; payment QR codes are batch-signed but never reused.
- Server pages fetch independent Supabase queries in parallel (`Promise.all`, auth check included) and embed expense splits in the expenses query; home goes from ~11 sequential round trips to 3, insights/expenses/dashboard to 1–3.
- Vercel function region pinned to `icn1` (Seoul, next to the Supabase prod database) in `vercel.json`.
- Password-reset links fall back to the Vercel deployment URL (then localhost) when `NEXT_PUBLIC_SITE_URL` is unset, so previews link back to themselves.
- Service worker rewritten: network-only navigations, cache-first capped `/_next/static/`, stale-while-revalidate icons/manifest; never caches pages, RSC, API or cross-origin (Supabase) requests.
- Service worker cache name and registration URL are tied to the build ID (git SHA); no more auto `skipWaiting`/`clients.claim`.
- Safe-area insets applied to the page body and BottomNav (top/left/right/bottom).
- Refreshed PWA icons (apple-touch, 192, 512, 512 maskable) in `public/icons/`.
- Maskable icon regenerated with ~20% padding on the app background so Android masks no longer crop it (`scripts/generate-maskable-icon.mjs`).

### Removed
- Unused Next.js starter SVGs from `public/`.

## Planned
- Payment methods for BDT/INR houses: add bKash and UPI providers (the `member_payment_methods.provider` check currently allows only duitnow, maybank, tng, other) and their labels on the pay page.
