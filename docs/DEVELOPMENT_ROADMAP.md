# Development Roadmap

**splitsettl.** was built iteratively across structured engineering milestones, verifying linting, TypeScript strictness, tests, and production builds at each step:

- **Foundation, Design System & Rebrand (Complete):** Next.js App Router, Tailwind CSS v4 dark/light design tokens, `splitsettl.` wordmark & vector emblem, public landing page, and documentation.
- **Dashboard Shell & Group Workspace (Complete):** Linear-inspired collapsible sidebar, mobile bottom navigation, Bento dashboard, 5-tab group workspace, and slide-out Add/Edit Expense drawer.
- **Financial Engine & Settlements (Complete):** Integer-paise allocation (Equal, Exact, Percentage, Shares), multi-payer support, greedy debt simplification, manual settlements, UPI QR, and Vitest unit tests.
- **Intelligent Automation & Analytics (Complete):** Server-side Gemini API Smart Expense Assistant (English & Hinglish with local fallback + confirmation), Tesseract.js receipt OCR itemizer, Recharts analytics, linear budget forecasting, anomaly alerts, and CSV/JSON export.
- **Neon Auth, Lakebase Postgres & Security (Complete):** Normalized Postgres schema, `@neon/auth` Email/Password + Google OAuth + 6-digit Email OTP password recovery, `proxy.ts` route protection, and `/join/[code]` multi-device group invites.
- **Production Deployment & Presentation (Complete):** Deployed on Vercel (`https://splitsettl.vercel.app`, region `sin1`), verified end-to-end with Playwright & Vitest, pushed to GitHub, and packaged in `SplitSettl_Project_Presentation.pdf`.
