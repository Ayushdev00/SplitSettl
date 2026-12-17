import Link from "next/link";
import { SplitSmartLogo } from "@/components/brand/splitsmart-logo";

/**
 * Minimal fintech footer summarizing project scope and navigation anchors.
 */
export function Footer() {
  return (
    <footer className="bg-background">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-8 border-b border-border pb-8 sm:flex-row sm:items-center">
          <div>
            <SplitSmartLogo showTagline />
            <p className="mt-3 max-w-md text-xs leading-relaxed text-muted-foreground">
              An intelligent, open-source expense-sharing web application built
              with Next.js, TypeScript, Tailwind CSS, and deterministic minor-unit
              accounting.
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground"
          >
            <Link href="/signup" className="hover:text-foreground">
              Sign up
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <a href="#faq" className="hover:text-foreground">
              FAQ
            </a>
          </nav>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            Cloud-synced via Neon · Zero ads · No real-money custody or
            payment processing.
          </p>
          <p className="font-mono text-[11px]">
            splitsettl. · Split. Settle. Repeat.
          </p>
        </div>
      </div>
    </footer>
  );
}
