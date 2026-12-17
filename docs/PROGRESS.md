# Development Progress Tracker

## Neon Postgres + Neon Auth Cloud Sync & Vercel Production — Completed
**Status:** Live on Vercel (`https://splitsettl.vercel.app`) backed by Neon Lakebase Postgres & Managed Better Auth.

### Completed Checklist
- [x] Inspected workspace and built Next.js App Router foundation with TypeScript strict mode, Tailwind CSS v4, ESLint, and **splitsettl.** design system.
- [x] Implemented integer-paise financial engine (`src/lib/group-ledger.ts`) with single/multi-payer splits (equal, exact, percentage, shares), greedy debt simplification, recurring expenses, and Vitest unit tests.
- [x] Built AppShell collapsible sidebar, Bento Dashboard, Groups & Expenses workspace, Settlements + UPI QR, Activity History + JSON backups, Smart Assistant (`/api/assistant/parse`), Receipt Scanner (Tesseract.js), Budgets & Recharts Analytics, and Settings.
- [x] Linked Neon project `gentle-wildflower-66178007` (`SpilitSettl`, branch `production`) and enabled Neon Auth (`@neon/auth` Managed Better Auth) with trusted Vercel origins.
- [x] Applied normalized Lakebase Postgres schema (`neon/migrations/001_splitsmart_schema.sql`) and wired `pg` Pool + `@vercel/functions` Fluid compute (`src/lib/neon/db.ts`).
- [x] Implemented `/api/auth/[...path]`, `/api/health`, `/api/workspace` (atomic transactional differential sync), `/api/groups/join`, and `/join/[code]` invite landing page.
- [x] Integrated Neon Auth + background/focus sync into client stores (`src/lib/cloud-sync.ts`, `src/lib/local-auth-store.ts`, `CloudWorkspaceBridge`) while preserving Guest Local Mode when signed out.
- [x] Synced Neon environment variables to Vercel and deployed to production (`https://splitsettl.vercel.app`).
