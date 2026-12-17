# splitsettl.

**Split. Settle. Repeat.**

splitsettl. is a modern, intelligent, open-source expense-sharing web application built with Next.js, TypeScript, and Tailwind CSS. It helps friends, roommates, travellers, and college groups record shared expenses, split bills accurately using integer minor-unit arithmetic, simplify debts, and gain visibility into group spending.

> **Current Status: Phase 1 Complete (Foundation, Design System & Landing Page)**
> Authentication, PostgreSQL/Supabase persistence, Gemini NLP, and Tesseract.js OCR are planned for upcoming phases and are **not** active yet. The interactive split calculator on the landing page runs locally in your browser using sample demonstration data.

## Technology Stack

- **Framework:** Next.js (App Router, React 19, TypeScript strict mode)
- **Styling:** Tailwind CSS v4 with custom dark/light design tokens (`Geist` & `Geist Mono`)
- **UI & Motion:** Reusable shadcn-style primitives (`class-variance-authority`, `clsx`, `tailwind-merge`), `lucide-react`, `framer-motion`, `next-themes`
- **Planned Backend & AI (Phases 3–8):** Supabase (Auth + PostgreSQL + RLS), Gemini API (server-side NLP), Tesseract.js (client-side receipt OCR), Recharts, Vitest, Playwright

## Running Locally

```bash
# Install dependencies
npm install

# Start the development server
npm run dev

# Run ESLint
npm run lint

# Run TypeScript type check
npx tsc --noEmit

# Build for production
npm run build
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Documentation

- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema Plan](docs/DATABASE_SCHEMA.md)
- [Algorithms & Financial Math](docs/ALGORITHMS.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [Progress Tracker](docs/PROGRESS.md)
- [Testing Strategy](docs/TESTING.md)
