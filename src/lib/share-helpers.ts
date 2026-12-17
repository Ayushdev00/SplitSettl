import { computeGroupLedger, type ExpenseGroup } from "@/lib/group-ledger";
import { formatInrFromPaise } from "@/lib/utils";

/**
 * Generates a clean, WhatsApp-ready text summary for a group's expenses and simplified settlements.
 */
export function formatWhatsAppGroupSummary(group: ExpenseGroup): string {
  const ledger = computeGroupLedger(group);
  const lines: string[] = [
    `*splitsettl. — ${group.name}*`,
    `Total spent: ${formatInrFromPaise(ledger.totalSpentPaise)} (${group.expenses.length} expense${group.expenses.length === 1 ? "" : "s"})`,
    "",
    "*Net Balances:*",
    ...ledger.memberSummaries.map((m) => {
      const status =
        m.netPaise === 0 ? "Settled" : formatInrFromPaise(m.netPaise, true);
      return `• ${m.name}: ${status}`;
    }),
  ];

  lines.push("");
  if (ledger.suggestedTransfers.length > 0) {
    lines.push("*Suggested Settlements:*");
    for (const t of ledger.suggestedTransfers) {
      lines.push(
        `• ${t.fromName} → ${t.toName}: ${formatInrFromPaise(t.amountPaise)}`
      );
    }
  } else {
    lines.push("All balances are settled!");
  }

  return lines.join("\n");
}

const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/;

export function isValidUpiId(upiId: string): boolean {
  return UPI_ID_RE.test(upiId.trim());
}

/**
 * Builds an NPCI UPI deep-link URI for convenient peer-to-peer payment via any installed UPI app.
 * splitsettl. does not process or custody money; users record settlement after paying externally.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountPaise: number;
  note: string;
}): string {
  const amountInr = (Math.max(0, params.amountPaise) / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || "splitsettl. Friend",
    am: amountInr,
    cu: "INR",
    tn: params.note.trim().slice(0, 50) || "splitsettl. settlement",
  });
  return `upi://pay?${query.toString()}`;
}
