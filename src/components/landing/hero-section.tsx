"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, ShieldCheck, Calculator } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const PRINCIPLES = [
  "Integer paise precision (no float drift)",
  "Greedy debt simplification",
  "Transparent math breakdown",
  "Free & open-source core",
];

/**
 * Landing hero introducing SplitSmart with focused fintech typography and clear CTAs.
 */
export function HeroSection() {
  return (
    <section className="relative border-b border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:py-28">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="max-w-3xl"
        >
          <div className="mb-6 flex flex-wrap items-center gap-2.5">
            <Badge variant="accent">
              <Calculator className="h-3 w-3" />
              splitsettl. · Intelligent Expense Sharing
            </Badge>
            <Badge variant="default">
              <ShieldCheck className="h-3 w-3" />
              Split. Settle. Repeat.
            </Badge>
          </div>

          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl lg:leading-[1.08]">
            Good memories.{" "}
            <span className="text-accent">Fair expenses.</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Split bills, simplify debts and manage shared expenses intelligently.
            Spend more time making memories and less time calculating who owes
            whom.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/signup">
              <Button size="lg" className="w-full sm:w-auto">
                Create free account
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/login">
              <Button variant="outline" size="lg" className="w-full sm:w-auto">
                Sign in
              </Button>
            </Link>
          </div>

          <ul className="mt-10 grid grid-cols-1 gap-2.5 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map((item) => (
              <li
                key={item}
                className="flex items-center gap-2 text-xs font-medium text-muted-foreground"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </motion.div>
      </div>
    </section>
  );
}
