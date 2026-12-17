# Development Roadmap

SplitSmart is built iteratively across 10 structured phases, verifying linting, type safety, and builds at each milestone.

- **Phase 1 (Complete):** Project foundation, branding, design system (`#09090B`, `#141417`, `#10B981`, Geist), dark/light themes, landing page, interactive local split demo, and initial documentation.
- **Phase 2:** Authenticated UI shell, collapsible desktop sidebar, compact mobile navigation, and structural page routes.
- **Phase 3:** Supabase setup, authentication (Email, Google OAuth, password recovery), protected routes, and user profiles.
- **Phase 4:** Group management, friendships, member roles, and full expense CRUD workflows.
- **Phase 5:** Production financial engine in `src/lib/finance/`, comprehensive Vitest unit tests, greedy settlement suggestions, and manual settlement recording.
- **Phase 6:** Server-side Gemini API Smart Expense Assistant (English & Hinglish with mandatory user confirmation) and client-side Tesseract.js receipt OCR itemizer.
- **Phase 7:** Group budget planner, spend-rate forecasting (distinguished clearly from ML), Recharts analytics dashboard, rule-based unusual spending alerts, and CSV export.
- **Phase 8:** Guest groups via secure expiring invite links and QR codes.
- **Phase 9:** Security audit (RLS verification, input validation, upload guards), accessibility audit, performance tuning, and Playwright E2E test suite.
- **Phase 10:** Vercel deployment preparation, final documentation polish, and viva presentation guide.
