# splitsettl.

**Split. Settle. Repeat.**

**splitsettl.** is a production-deployed, intelligent expense-sharing web application built with Next.js 16, TypeScript, Tailwind CSS, and Neon Lakebase Postgres. It helps friends, roommates, travellers, and college groups log shared bills, compute fair splits in integer paise, simplify debts, scan receipts, and sync live across devices via invite links.

- **Live Web App:** [https://splitsettl.vercel.app](https://splitsettl.vercel.app)
- **Project Presentation:** [SplitSettl_Project_Presentation.pdf](SplitSettl_Project_Presentation.pdf)

## Implemented Features

- **Neon Auth & Signup-Gated Workspace:** Email/password registration, Google OAuth, 6-digit Email OTP password recovery, and Next.js 16 server `proxy.ts` protection for authenticated routes (`/dashboard`, `/groups`, `/settlements`, `/activity`, `/analytics`, `/assistant`, `/scanner`, `/settings`).
- **Live Cloud Sync & Multi-Device Invites:** Normalized Neon Lakebase Postgres schema (`neon/migrations/001_splitsmart_schema.sql`), batched `UNNEST` transactions, and shareable `/join/[code]` group invite links.
- **Deterministic Integer-Paise Engine:** Single and multi-payer bills supporting Equal, Exact, Percentage, and Shares splits with remainder-safe integer accounting (`src/lib/group-ledger.ts`).
- **Greedy Debt Simplification & Settlements:** Reduces group transfers while preserving exact member net balances, with `upi://pay` QR codes, WhatsApp summaries, and manual settlement history.
- **Smart Expense Assistant & Receipt OCR:** English/Hinglish NLP expense parsing (`/api/assistant/parse` with Gemini API + local fallback) and in-browser Tesseract.js receipt itemization with human confirmation.
- **Budgets, Analytics & Backups:** Interactive Recharts visualizations, linear daily run-rate budget forecasts, rule-based anomaly alerts, CSV export, and JSON backup/restore.

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript strict mode, Tailwind CSS v4, Framer Motion, Lucide React, Recharts
- **Auth & Database:** Neon Auth (Managed Better Auth `@neon/auth`), Neon Lakebase Postgres (`pg` + `@vercel/functions`)
- **AI & OCR:** Gemini API (server-side route with deterministic fallback), Tesseract.js
- **Testing & Deployment:** Vitest (`13` unit tests), Playwright E2E, Vercel (`sin1`)

## Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see .env.example)
cp .env.example .env.local

# 3. Start the development server
npm run dev

# 4. Run quality checks
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Documentation

- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Algorithms & Financial Math](docs/ALGORITHMS.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [Progress Tracker](docs/PROGRESS.md)
- [Testing Strategy](docs/TESTING.md)
