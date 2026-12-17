import { allocateByWeights } from "@/lib/group-ledger";

export interface ReceiptLineItem {
  id: string;
  name: string;
  pricePaise: number;
  assignedMemberIds: string[];
}

export interface ParsedReceipt {
  merchant: string;
  dateIso: string;
  items: { name: string; pricePaise: number }[];
  taxPaise: number;
  discountPaise: number;
  detectedTotalPaise: number;
}

export interface ItemizedAllocationResult {
  valid: boolean;
  validationMessage: string | null;
  subtotalPaise: number;
  grandTotalPaise: number;
  owedByMember: Record<string, number>;
}

const SUMMARY_KEYWORD_RE =
  /\b(sub\s*total|subtotal|grand\s*total|net\s*amount|amount\s*payable|total|cgst|sgst|igst|gst|tax|vat|service\s*charge|discount|round\s*off|cash|upi|card|change|balance)\b/i;

const DATE_LINE_RE = /^\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s*$/;

/**
 * Extracts merchant, date, line items, taxes, discounts, and total from raw OCR receipt text.
 */
export function parseReceiptText(rawText: string): ParsedReceipt {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let merchant = "Restaurant Bill";
  for (const line of lines.slice(0, 5)) {
    if (/[a-zA-Z]{3,}/.test(line) && !/\d{4,}/.test(line) && !SUMMARY_KEYWORD_RE.test(line)) {
      merchant = line.replace(/[^a-zA-Z0-9\s&'.-]/g, "").trim() || merchant;
      break;
    }
  }

  let dateIso = new Date().toISOString().slice(0, 10);
  const dateMatch = rawText.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
  if (dateMatch?.[1]) {
    const rawDate = dateMatch[1];
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      dateIso = rawDate;
    } else {
      const parts = rawDate.split(/[/-]/);
      if (parts.length === 3) {
        const d = parts[0].padStart(2, "0");
        const m = parts[1].padStart(2, "0");
        const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
        dateIso = `${y}-${m}-${d}`;
      }
    }
  }

  const items: { name: string; pricePaise: number }[] = [];
  let taxPaise = 0;
  let discountPaise = 0;
  let detectedTotalPaise = 0;

  for (const line of lines) {
    if (DATE_LINE_RE.test(line)) continue;
    const priceMatch = line.match(/(?:₹|rs\.?|inr)?\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*$/i);
    if (!priceMatch) continue;

    const numeric = Number.parseFloat(priceMatch[1].replace(",", "."));
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    const paise = Math.round(numeric * 100);

    const lower = line.toLowerCase();
    if (/(cgst|sgst|igst|gst|tax|vat|service\s*charge)/.test(lower)) {
      taxPaise += paise;
      continue;
    }
    if (/(discount|coupon|promo|off\b)/.test(lower)) {
      discountPaise += paise;
      continue;
    }
    if (/(grand\s*total|net\s*amount|amount\s*payable|\btotal\b)/.test(lower)) {
      detectedTotalPaise = Math.max(detectedTotalPaise, paise);
      continue;
    }
    if (SUMMARY_KEYWORD_RE.test(lower)) {
      continue;
    }

    const rawName = line.slice(0, priceMatch.index).trim();
    const cleanedName = rawName
      .replace(/^\d+\s*[x×]?\s*/i, "")
      .replace(/[-:.*]+$/, "")
      .trim();

    if (cleanedName.length >= 2) {
      items.push({ name: cleanedName, pricePaise: paise });
    }
  }

  const itemsSum = items.reduce((acc, it) => acc + it.pricePaise, 0);
  if (detectedTotalPaise === 0) {
    detectedTotalPaise = Math.max(0, itemsSum + taxPaise - discountPaise);
  }

  return {
    merchant,
    dateIso,
    items,
    taxPaise,
    discountPaise,
    detectedTotalPaise,
  };
}

/**
 * Allocates each line item across its assigned members and proportionally distributes
 * tax and discount across members based on their pre-tax item subtotals.
 */
export function allocateItemizedReceipt(
  items: ReceiptLineItem[],
  taxPaise: number,
  discountPaise: number,
  memberIds: string[]
): ItemizedAllocationResult {
  const owedByMember: Record<string, number> = {};
  for (const id of memberIds) {
    owedByMember[id] = 0;
  }

  if (items.length === 0) {
    return {
      valid: false,
      validationMessage: "Add at least one line item to split the receipt.",
      subtotalPaise: 0,
      grandTotalPaise: 0,
      owedByMember,
    };
  }

  for (const item of items) {
    if (item.pricePaise < 0) {
      return {
        valid: false,
        validationMessage: `Item "${item.name}" cannot have a negative price.`,
        subtotalPaise: 0,
        grandTotalPaise: 0,
        owedByMember,
      };
    }
    const validAssigned = item.assignedMemberIds.filter((id) =>
      memberIds.includes(id)
    );
    if (validAssigned.length === 0 && item.pricePaise > 0) {
      return {
        valid: false,
        validationMessage: `Assign at least one person to "${item.name || "Untitled item"}".`,
        subtotalPaise: 0,
        grandTotalPaise: 0,
        owedByMember,
      };
    }
    const shares = allocateByWeights(
      item.pricePaise,
      validAssigned.map(() => 1)
    );
    validAssigned.forEach((id, idx) => {
      owedByMember[id] = (owedByMember[id] ?? 0) + (shares[idx] ?? 0);
    });
  }

  const subtotalPaise = memberIds.reduce(
    (acc, id) => acc + (owedByMember[id] ?? 0),
    0
  );
  const subtotals = memberIds.map((id) => owedByMember[id] ?? 0);

  if (taxPaise > 0 && subtotalPaise > 0) {
    const taxShares = allocateByWeights(taxPaise, subtotals);
    memberIds.forEach((id, idx) => {
      owedByMember[id] += taxShares[idx] ?? 0;
    });
  }

  const safeDiscount = Math.min(discountPaise, subtotalPaise + taxPaise);
  if (safeDiscount > 0 && subtotalPaise > 0) {
    const discountWeights = memberIds.map((id) => owedByMember[id] ?? 0);
    const discountShares = allocateByWeights(safeDiscount, discountWeights);
    memberIds.forEach((id, idx) => {
      owedByMember[id] = Math.max(0, owedByMember[id] - (discountShares[idx] ?? 0));
    });
  }

  const grandTotalPaise = memberIds.reduce(
    (acc, id) => acc + (owedByMember[id] ?? 0),
    0
  );

  if (grandTotalPaise <= 0) {
    return {
      valid: false,
      validationMessage: "Grand total must be greater than ₹0.",
      subtotalPaise,
      grandTotalPaise,
      owedByMember,
    };
  }

  return {
    valid: true,
    validationMessage: null,
    subtotalPaise,
    grandTotalPaise,
    owedByMember,
  };
}
