# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

- `npm run dev` — dev server (also regenerates the AGENTS.md block above)
- `npm run build` / `npm start` — production build / serve
- `npm run lint` — ESLint (flat config, `eslint-config-next`)

There is no test runner configured. Type-check with `npx tsc --noEmit`.

Required env (`.env.local`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, and `GOOGLE_CLOUD_PROJECT_ID` / `GOOGLE_CLOUD_CLIENT_EMAIL` / `GOOGLE_CLOUD_PRIVATE_KEY` (Vision OCR; the key uses literal `\n` that the route converts to newlines).

## Architecture

"Hisab Lah" — a roommate expense-splitting app. Next.js 16 App Router + React 19 + Tailwind 4 + Supabase (auth, Postgres with RLS, Storage). Path alias `@/*` → repo root. Next.js 16 conventions differ from older versions: the middleware file is `proxy.ts` (exports `proxy`, not `middleware`), which just calls `updateSession` in `lib/supabase/proxy.ts` to refresh the Supabase session cookies on every request. Read `node_modules/next/dist/docs/` before using Next APIs.

### Data access pattern
There is no API layer or ORM. Pages are server components that call `createClient()` from `lib/supabase/server.ts` (cookie-based `@supabase/ssr`) and query tables directly; each page does its own `supabase.auth.getUser()` and `redirect("/login")`. Mutations are colocated Server Actions (`actions.ts` next to the route, `"use server"`, returning `{ error }` state for `useActionState` forms, then `revalidatePath`/`redirect`). Large Server Action bodies are allowed up to 12mb (`next.config.ts`) for receipt uploads. `lib/supabase/client.ts` is the browser client.

Authorization is enforced by Postgres, not app code: RLS plus helper functions (`is_house_member`, `house_member_belongs_to_house`) and integrity triggers (`validate_*_house`) that keep expenses/splits/comments/grocery rows within a single house. The single schema snapshot is `supabase/migrations/20260901_v2_hardening.sql` (functions, triggers, RLS, storage policies; no table DDL). Multi-step writes that must be atomic are SQL RPCs (`delete_house_completely`, `replace_recurring_bill_structure`). Storage buckets (`receipts`, `payment-qrs`, `payment-proofs`, `avatars`) are private; the UI reads them via `createSignedUrl`. Schema changes must be applied to Supabase separately — keep migration files in sync.

User actions are recorded via `writeAuditLog` (`lib/audit.ts`), which logs but never throws on failure; it feeds the Activity page.

### Domain model (house-scoped)
Everything lives under `app/house/[id]/…`: expenses (split methods `equal | exact | percentage | shares`, plus itemized expenses with per-item member assignment), grocery runs, settlements, recurring bills, categories, payment methods (multiple QR methods), balances, insights, activity, CSV/ZIP export routes, and a `pay/[memberId]` page. Members (`house_members`) can be placeholders that a real user later claims via the invite code (`app/join/[code]`).

`lib/balances.ts` is the core money logic: net balance = paid − owed ± settlements, then simplified into minimal `Debt`s. Expenses carry a `balance_group` (`big_bill` | `daily`); `calculateGroupBalances` computes per-group balances and intentionally ignores settlements (settlements aren't tagged by group). Amounts arrive from Supabase as `number | string`, so always `Number()` them.

### Receipt OCR pipeline
Client: `lib/receipt-image.ts` (HEIC→JPEG, resize to 1800px, compress) → `lib/receipt-ocr.ts` `scanReceipt` POSTs to `app/api/receipt-ocr/route.ts` (Node runtime, auth-gated, 8MB limit, Google Cloud Vision, returns text plus word/line boxes) → `lib/receipt-parser.ts` `parseReceiptText` (~3000 lines of heuristics) extracts title/amount/date/category/items and flags `purchase` vs `payment_slip`. Results prefill the expense and grocery-run forms (`receipt-import-prefill.tsx`).

### Style note
Existing code is formatted with very vertical, one-token-per-line style in many files (e.g. `lib/balances.ts`, `proxy.ts`); match the surrounding file when editing.

## Change logging
- After each completed task, update CHANGELOG.md under "Unreleased" with a one-line entry (Added / Fixed / Changed).
- Then commit with a conventional message, e.g. "fix: service worker cache not updating".
- Never commit broken builds — run the build first.
