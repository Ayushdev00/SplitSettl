"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface FaqItem {
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  {
    question: "Why does splitsettl. calculate everything in integer paise?",
    answer:
      "Standard floating-point numbers (like 0.1 + 0.2) introduce tiny rounding discrepancies over dozens of splits. Converting INR to integer paise (₹1 = 100 paise) and distributing remainders deterministically guarantees that allocated shares always sum to the exact bill total and group net balances sum to zero.",
  },
  {
    question: "Does greedy debt simplification always find the absolute minimum number of transfers?",
    answer:
      "Not necessarily in every theoretical graph. Finding the strict global minimum number of transactions is an NP-hard subset-sum problem. splitsettl. uses a fast, deterministic greedy algorithm that matches the largest debtor with the largest creditor, substantially reducing transfers while preserving every member’s exact net balance.",
  },
  {
    question: "How are accounts and expense history saved?",
    answer:
      "Sign up to unlock your private dashboard backed by Neon Auth and Neon Lakebase Postgres, keeping groups, balances, and settlements synced across devices with JSON backup export/restore anytime.",
  },
  {
    question: "How does the Smart Expense Assistant avoid AI calculation errors?",
    answer:
      "The Smart Assistant extracts structured draft fields (title, amount, participants, and proposed split type) and always requires explicit user review and confirmation. Final numbers are computed and validated by our deterministic TypeScript financial engine.",
  },
  {
    question: "Does splitsettl. process real UPI payments or hold money?",
    answer:
      "No. splitsettl. is a transparent expense ledger and settlement tracker. You can generate a UPI QR code for convenience and mark settlements manually after paying externally — there is no payment custody or bank integration.",
  },
];

/**
 * Accessible FAQ accordion addressing technical and product questions transparently.
 */
export function FaqSection() {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);

  return (
    <section id="faq" className="border-b border-border bg-background">
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="text-center">
          <Badge variant="default" className="mb-3">
            FAQ
          </Badge>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Frequently asked questions
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Clear answers about our financial math, AI safeguards, and rollout phases.
          </p>
        </div>

        <div className="mt-10 divide-y divide-border rounded-xl border border-border bg-surface">
          {FAQS.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-elevated/40 cursor-pointer"
                >
                  <span className="text-sm font-medium text-foreground sm:text-base">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                      isOpen && "rotate-180 text-accent"
                    )}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm leading-relaxed text-muted-foreground">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
