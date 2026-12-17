# Testing Strategy

## Phase 1 Verification
Phase 1 focuses on UI architecture, static quality, and visual/interactive verification:
- **Linting:** `npm run lint` (ESLint with Next.js core-web-vitals & TypeScript rules).
- **Type Checking:** `npx tsc --noEmit` (strict TypeScript compilation check).
- **Production Build:** `npm run build` (verifies App Router compilation, CSS bundling, and server/client component boundaries).
- **Browser Inspection:** Manual and automated browser inspection across desktop and mobile viewports, verifying dark/light theme toggling, interactive demo calculations, and zero console/hydration errors.

## Planned Automated Test Suites (Phases 5 & 9)
- **Vitest (Unit Tests — Phase 5):**
  - Minor-unit paise allocation across Equal, Exact, Percentage, and Shares splits.
  - Remainder distribution determinism (`sum(owed) === total`).
  - Net-zero group balance invariant (`sum(net) === 0`).
  - Rejection of invalid/negative amounts and mismatched splits.
  - Greedy debt simplification preserving exact member net balances.
- **Playwright (End-to-End Tests — Phase 9):**
  - Authentication flows and protected route redirects.
  - Creating groups, adding expenses, editing/deleting expenses, recording settlements.
  - Budget planner warnings and CSV export.
