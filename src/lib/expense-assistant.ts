import { allocateByWeights, type SplitMethod } from "@/lib/group-ledger";

export interface AssistantParticipantDraft {
  name: string;
  exactPaise?: number;
}

export interface AssistantPayerDraft {
  name: string;
  paidPaise: number;
}

export interface ParsedExpenseDraft {
  title: string;
  category: string;
  totalPaise: number;
  payers: AssistantPayerDraft[];
  splitMethod: SplitMethod;
  participants: AssistantParticipantDraft[];
  confidenceNote: string;
  source: "gemini" | "local_parser";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function inferCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/(dinner|lunch|breakfast|food|pizza|chai|coffee|tea|biryani|snack|restaurant|cafe|khana)/.test(lower)) {
    return "Food & Dining";
  }
  if (/(cab|uber|ola|auto|fuel|petrol|diesel|toll|flight|train|bus|trip|hotel|stay)/.test(lower)) {
    return "Travel & Transport";
  }
  if (/(rent|wifi|internet|electricity|water|bill|gas|maintenance)/.test(lower)) {
    return "Rent & Utilities";
  }
  if (/(grocery|groceries|milk|vegetables|blinkit|zepto|instamart)/.test(lower)) {
    return "Groceries";
  }
  if (/(movie|ticket|concert|party|game)/.test(lower)) {
    return "Entertainment";
  }
  return "General";
}

function inferTitle(text: string, category: string): string {
  const forMatch = text.match(/\b(?:for|ke liye)\s+([a-zA-Z0-9\s&-]{2,32}?)(?=\s+(?:with|among|between|but|and\s+[A-Z]|par|lekin|₹|\d|$))/i);
  if (forMatch?.[1]) {
    const cleaned = forMatch[1].trim().replace(/\s+/g, " ");
    if (cleaned.length >= 2) {
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
  }
  return category === "General" ? "Shared Expense" : category;
}

/**
 * Deterministic English & Hinglish rule-based parser used as a safe fallback when
 * GEMINI_API_KEY is not configured, and to keep local development transparent.
 */
export function parseNaturalExpenseLocal(
  prompt: string,
  groupMemberNames: string[]
): ParsedExpenseDraft {
  const text = prompt.trim();
  const category = inferCategory(text);
  const title = inferTitle(text, category);

  // Extract explicit exception clause like "but Aman only had food worth ₹300" or "Aman ka sirf 300"
  const exceptionMatch = text.match(
    /(?:but|except|par|lekin)\s+([A-Za-z]+)\s+(?:only\s+had(?:\s+[a-z]+)*\s+(?:worth|of)?|ka\s+sirf|sirf|spent)\s*(?:₹|rs\.?\s*|inr\s*)?(\d+(?:\.\d{1,2})?)/i
  );

  let textWithoutException = text;
  let exceptionName: string | null = null;
  let exceptionPaise = 0;

  if (exceptionMatch) {
    exceptionName = exceptionMatch[1].trim();
    exceptionPaise = Math.round(Number.parseFloat(exceptionMatch[2]) * 100);
    textWithoutException = text.replace(exceptionMatch[0], " ");
  }

  // Detect multi-payer patterns like "Aarav paid 500 and Rahul paid 300"
  const multiPayerRegex =
    /\b([A-Za-z]+)\s+(?:paid|gave|diya|diye)\s*(?:₹|rs\.?\s*|inr\s*)?(\d+(?:\.\d{1,2})?)/gi;
  const payerMatches: { rawName: string; paidPaise: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = multiPayerRegex.exec(textWithoutException)) !== null) {
    const rawName = m[1].trim();
    const paidPaise = Math.round(Number.parseFloat(m[2]) * 100);
    if (paidPaise > 0) {
      payerMatches.push({ rawName, paidPaise });
    }
  }

  // Fallback amount extraction if not caught by "<name> paid <amount>"
  let totalPaise = 0;
  let payers: AssistantPayerDraft[] = [];

  const resolveMemberName = (raw: string): string => {
    const lower = raw.toLowerCase();
    if (lower === "i" || lower === "me" || lower === "maine" || lower === "mai") {
      return groupMemberNames[0] ?? "You";
    }
    const matched = groupMemberNames.find(
      (g) => g.toLowerCase() === lower || g.toLowerCase().startsWith(lower)
    );
    return matched ?? raw.charAt(0).toUpperCase() + raw.slice(1);
  };

  if (payerMatches.length > 0) {
    payers = payerMatches.map((pm) => ({
      name: resolveMemberName(pm.rawName),
      paidPaise: pm.paidPaise,
    }));
    totalPaise = payers.reduce((acc, p) => acc + p.paidPaise, 0);
  } else {
    const amtMatch = textWithoutException.match(
      /(?:₹|rs\.?\s*|inr\s*)?(\d+(?:\.\d{1,2})?)/i
    );
    if (amtMatch) {
      totalPaise = Math.round(Number.parseFloat(amtMatch[1]) * 100);
    }
    payers = [
      {
        name: groupMemberNames[0] ?? "You",
        paidPaise: totalPaise,
      },
    ];
  }

  // Match known group members mentioned in the prompt
  const mentionedKnown = groupMemberNames.filter((member) => {
    const regex = new RegExp(`\\b${escapeRegExp(member)}\\b`, "i");
    return regex.test(text);
  });

  // Also capture capitalized names after "with / between / and"
  const extraNames: string[] = [];
  const withSection = textWithoutException.match(
    /\b(?:with|between|among|ke saath)\s+([A-Za-z,\s&]+?)(?=\s+(?:for|on|but|par|lekin|$))/i
  );
  if (withSection?.[1]) {
    for (const token of withSection[1].split(/,|\band\b|\baur\b|&/i)) {
      const clean = token.trim();
      if (clean.length >= 2 && /^[A-Za-z]+$/.test(clean)) {
        extraNames.push(resolveMemberName(clean));
      }
    }
  }

  const participantSet = new Map<string, string>();
  for (const p of payers) {
    participantSet.set(p.name.toLowerCase(), p.name);
  }
  for (const k of mentionedKnown) {
    participantSet.set(k.toLowerCase(), k);
  }
  for (const e of extraNames) {
    participantSet.set(e.toLowerCase(), e);
  }
  if (exceptionName) {
    const resolved = resolveMemberName(exceptionName);
    participantSet.set(resolved.toLowerCase(), resolved);
  }

  let participantNames = Array.from(participantSet.values());
  if (participantNames.length === 0) {
    participantNames = [...groupMemberNames];
  }

  // If an exception amount was specified (e.g. "Aman only had ₹300"), compute exact split
  if (
    exceptionName &&
    exceptionPaise > 0 &&
    exceptionPaise < totalPaise &&
    participantNames.length >= 2
  ) {
    const resolvedException = resolveMemberName(exceptionName);
    const others = participantNames.filter(
      (n) => n.toLowerCase() !== resolvedException.toLowerCase()
    );
    const remainingPaise = totalPaise - exceptionPaise;
    const otherShares = allocateByWeights(
      remainingPaise,
      others.map(() => 1)
    );

    const participants: AssistantParticipantDraft[] = participantNames.map(
      (name) => {
        if (name.toLowerCase() === resolvedException.toLowerCase()) {
          return { name, exactPaise: exceptionPaise };
        }
        const idx = others.findIndex((o) => o === name);
        return { name, exactPaise: otherShares[idx] ?? 0 };
      }
    );

    return {
      title,
      category,
      totalPaise,
      payers,
      splitMethod: "exact",
      participants,
      confidenceNote: `Parsed exact exception: ${resolvedException} = ₹${(exceptionPaise / 100).toFixed(2)}, remaining ₹${(remainingPaise / 100).toFixed(2)} split equally across ${others.length} others.`,
      source: "local_parser",
    };
  }

  return {
    title,
    category,
    totalPaise,
    payers,
    splitMethod: "equal",
    participants: participantNames.map((name) => ({ name })),
    confidenceNote:
      "Parsed via local rule-based English/Hinglish parser. Review amounts and members before saving.",
    source: "local_parser",
  };
}
