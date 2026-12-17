# Product Requirements Document (PRD)

## 1. Vision
SplitSmart is a free, responsive web application that makes group expense sharing transparent, fair, and low-friction without paywalls on core splitting features.

**Tagline:** *Split expenses, not friendships.*

## 2. Target Users
- **Friends & College Groups:** Dinners, canteen bills, campus events, shared subscriptions.
- **Roommates:** Monthly rent, Wi-Fi, electricity, groceries.
- **Travellers:** Road trips, homestays, fuel, tolls.
- **Couples:** Everyday shared household costs.

## 3. Scope Summary

### Implemented in Phase 1
- Responsive public landing page with navigation bar, hero, interactive local split calculator, FAQ accordion, and footer.
- Dark and light theme switching anchored to the SplitSmart design system (`#09090B`, `#141417`, `#10B981`, `#FAFAFA`, `#A1A1AA`, Geist typography).
- Original SplitSmart vector mark and wordmark.
- Interactive client-side split calculator supporting manual total amount entry, inline participant renaming, adding/removing members, and Equal, Exact, Percentage, and Shares splits in integer paise plus greedy settlement preview.

### Planned in Phases 2–10
- **Phase 2:** Authenticated app shell (collapsible desktop sidebar, mobile navigation), placeholder dashboard & pages.
- **Phase 3:** Supabase Auth (email/password, Google OAuth, password recovery) & user profiles.
- **Phase 4:** Groups, friendships, invitations, CRUD expense management.
- **Phase 5:** Production financial engine, comprehensive Vitest suite, debt simplification, manual settlement recording.
- **Phase 6:** Server-side Gemini Smart Expense Assistant (English/Hinglish with mandatory confirmation) & Tesseract.js receipt OCR itemizer.
- **Phase 7:** Group budget planner, mathematical spend-rate projection, analytics charts (Recharts), CSV export.
- **Phase 8:** Expiring guest group invite links & QR codes.
- **Phase 9–10:** Security audit, Playwright E2E suite, accessibility review, deployment & viva documentation.

## 4. Non-Goals (Explicit Boundaries)
- No real-money custody, bank integrations, UPI payment execution, or cryptocurrency transactions.
- No native mobile application (responsive web only).
- No unverified marketing claims, fake testimonials, or unconfirmed AI auto-writes to financial records.
