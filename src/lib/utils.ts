import * as React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merges Tailwind CSS class names safely while resolving conflicting utilities.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formats an integer minor-unit amount (paise) into a localized INR string.
 * Avoids floating-point currency rounding bugs by keeping math in paise until display.
 */
export function formatInrFromPaise(paise: number, showSign = false): string {
  const isNegative = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: absRupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absRupees);

  if (paise === 0) return formatted;
  if (isNegative) return `-${formatted}`;
  return showSign ? `+${formatted}` : formatted;
}

const emptySubscribe = () => () => {};
let cachedClientTodayIso: string | null = null;

function getClientTodayIso(): string {
  if (!cachedClientTodayIso) {
    cachedClientTodayIso = new Date().toISOString().slice(0, 10);
  }
  return cachedClientTodayIso;
}

/**
 * Returns today's YYYY-MM-DD date safely under Next.js Cache Components prerendering.
 */
export function useTodayIso(): string {
  return React.useSyncExternalStore(
    emptySubscribe,
    getClientTodayIso,
    () => "2026-12-07"
  );
}
