# System Architecture

## 1. High-Level Overview (Beginner-Friendly)
Think of SplitSmart in three clean layers:

1. **Presentation Layer (`src/app`, `src/components`)** — What the user sees and interacts with (landing page, forms, theme switcher, and later the dashboard).
2. **Domain / Calculation Layer (`src/lib`)** — Pure TypeScript functions that do math in integer paise, validate splits, and simplify debts. Keeping math out of React components makes it easy to test and reuse on both the client (for instant preview) and the server (for authoritative validation).
3. **Data & Integration Layer (Planned Phases 3–8)** — Supabase PostgreSQL with Row Level Security (RLS), Next.js Server Actions / Route Handlers for server-side Gemini API calls, and client-side Tesseract.js OCR workers.

## 2. Current Phase 1 Folder Structure

```text
src/
├── app/
│   ├── (app)/
│   │   ├── layout.tsx       # Authenticated-style AppShell wrapper
│   │   ├── activity/
│   │   │   └── page.tsx     # Activity history audit log & JSON backup/restore
│   │   ├── analytics/
│   │   │   └── page.tsx     # Group budget planner, Recharts charts, CSV export
│   │   ├── assistant/
│   │   │   └── page.tsx     # Smart Expense Assistant (Gemini / local fallback + confirm)
│   │   ├── dashboard/
│   │   │   └── page.tsx     # Dashboard metrics & recent activity (local workspace)
│   │   ├── groups/
│   │   │   └── page.tsx     # Dedicated ad-free Group & Multi-Expense workspace
│   │   ├── scanner/
│   │   │   └── page.tsx     # Client-side Tesseract.js OCR & itemized bill splitter
│   │   └── settlements/
│   │       └── page.tsx     # Dedicated manual settlement & payment history page
│   ├── api/
│   │   └── assistant/
│   │       └── parse/
│   │           └── route.ts # Server-side Gemini API route with local fallback
│   ├── globals.css          # Tailwind v4 tokens, dark/light CSS variables
│   ├── layout.tsx           # Geist & Geist Mono fonts, ThemeProvider, metadata
│   └── page.tsx             # Landing page entry
├── components/
│   ├── app/
│   │   └── app-shell.tsx    # Collapsible desktop sidebar & mobile navigation
│   ├── brand/
│   │   └── splitsmart-logo.tsx
│   ├── landing/
│   │   ├── faq-section.tsx
│   │   ├── footer.tsx
│   │   ├── hero-section.tsx
│   │   ├── interactive-demo.tsx
│   │   └── navbar.tsx
│   ├── providers/
│   │   └── theme-provider.tsx
│   ├── ui/
│   │   ├── badge.tsx
│   │   ├── button.tsx
│   │   ├── card.tsx
│   │   └── theme-toggle.tsx
│   └── workspace/
│       └── group-ledger-workspace.tsx
└── lib/
    ├── __tests__/           # Vitest unit tests for finance, OCR & NLP math
    ├── budget-analytics.ts  # Linear budget run-rate, anomaly rules & CSV export
    ├── expense-assistant.ts # Deterministic English/Hinglish expense parser
    ├── group-ledger.ts      # Pure TypeScript multi-expense paise ledger & greedy math
    ├── local-groups-store.ts # Browser localStorage sync via useSyncExternalStore
    ├── receipt-parser.ts    # OCR receipt line-item & proportional tax allocator
    └── utils.ts             # cn() class helper & INR paise formatting
```

## 3. Key Architectural Decisions in Phase 1
- **Tailwind CSS v4 with explicit `.dark` custom variant:** Configured `@custom-variant dark (&:where(.dark, .dark *));` so `next-themes` works cleanly with SSR and avoids theme flashing.
- **Separation of math from UI:** Even in Phase 1's demo, `src/lib/demo-split.ts` is completely decoupled from React state so the core logic is transparent and easy to extend in Phase 5.
- **React 19 hydration-safe theme toggle:** `ThemeToggle` uses `React.useSyncExternalStore` rather than `useEffect` + `setState` to satisfy `eslint-plugin-react-hooks` (`react-hooks/set-state-in-effect`) cleanly without cascading renders.
- **Turbopack worker-thread runtime strategy:** `next.config.ts` sets `experimental.turbopackPluginRuntimeStrategy: "forceWorkerThreads"` because Node.js 26 child-process loopback socket communication for `@tailwindcss/turbopack` hit `connect EPERM 127.0.0.1` in this environment. Standard Node 20–22 or Vercel deployments can revert to default `childProcesses` if preferred.
- **No premature backend coupling:** Database clients, auth middleware, and Gemini SDKs are intentionally omitted in Phase 1 so the foundation remains clean and fast.
