# System Architecture

## 1. High-Level Overview
**splitsettl.** is organized into three cleanly separated layers:

1. **Presentation Layer (`src/app`, `src/components`)** — Public landing page (`/`), signup/login/OTP recovery (`/signup`, `/login`), invite landing (`/join/[code]`), and the authenticated bento dashboard, group workspace, settlements, analytics, smart assistant, scanner, and settings inside `AppShell`.
2. **Domain & Sync Layer (`src/lib`)** — Pure TypeScript financial math in integer paise (`group-ledger.ts`), budget analytics (`budget-analytics.ts`), NLP/OCR parsers (`expense-assistant.ts`, `receipt-parser.ts`), and the optimistic cloud sync coordinator (`cloud-sync.ts`, `local-*-store.ts`).
3. **Auth, API & Database Layer (`src/proxy.ts`, `src/app/api`, `src/lib/neon`, `neon/migrations`)** — Next.js 16 server proxy protecting authenticated routes, Neon Managed Better Auth (`/api/auth/[...path]`), transactional Lakebase Postgres sync (`/api/workspace`, `/api/groups/join`) using batched `UNNEST` writes, and server-side Gemini parsing (`/api/assistant/parse`).

## 2. Implemented Folder Structure

```text
neon/
└── migrations/
    └── 001_splitsmart_schema.sql  # Normalized Lakebase Postgres tables (integer paise)
src/
├── proxy.ts                       # Next.js 16 route protection redirecting anon users -> /signup
├── app/
│   ├── (app)/                     # Authenticated AppShell workspace routes
│   │   ├── activity/page.tsx      # Audit trail & JSON backup export/restore
│   │   ├── analytics/page.tsx     # Budget planner, Recharts charts, CSV export
│   │   ├── assistant/page.tsx     # Natural-language / Hinglish expense assistant
│   │   ├── dashboard/page.tsx     # Bento financial overview & spending trend
│   │   ├── groups/page.tsx        # Dedicated 5-tab group workspace + invite links
│   │   ├── scanner/page.tsx       # Client-side Tesseract.js receipt OCR itemizer
│   │   ├── settings/page.tsx      # Profile, theme, and Neon Cloud Sync controls
│   │   └── settlements/page.tsx   # Greedy transfer suggestions, UPI QR & ledger
│   ├── api/
│   │   ├── assistant/parse/route.ts
│   │   ├── auth/[...path]/route.ts
│   │   ├── groups/join/route.ts
│   │   ├── health/route.ts
│   │   └── workspace/route.ts
│   ├── join/[code]/page.tsx       # Multi-device group invite accept page
│   ├── login/page.tsx             # Sign in, Google OAuth & 6-digit Email OTP password reset
│   ├── signup/page.tsx            # Account registration & Google OAuth
│   └── page.tsx                   # Public landing page
└── lib/
    ├── neon/                      # db.ts (pg + @vercel/functions), auth-server.ts, workspace-repo.ts
    ├── cloud-sync.ts              # Optimistic sync queue & live refresh coordinator
    ├── group-ledger.ts            # Integer paise splits & greedy debt simplification
    ├── budget-analytics.ts        # Category/member aggregations, linear run-rate & CSV
    ├── expense-assistant.ts       # Deterministic English/Hinglish parser
    ├── receipt-parser.ts          # OCR line-item & proportional tax/discount allocator
    └── __tests__/                 # Vitest unit tests (13 passing tests)
```

## 3. Key Architectural Decisions
- **Integer Minor Units (`paise`):** Every amount is validated and stored in `BIGINT` paise so rounding remainders are distributed deterministically and group net balances always sum to zero.
- **Co-located Serverless & Batched SQL:** Vercel Functions run in `sin1` alongside Neon `ap-southeast-1`, using `pg.Pool` + `@vercel/functions` `attachDatabasePool` and `UNNEST` batch inserts for fast transactional group updates.
- **Signup-Gated Dashboard with Server & Client Guards:** `src/proxy.ts` enforces Neon Auth sessions server-side before rendering `/dashboard` or workspace APIs, paired with client session checks in `AppShell`.
