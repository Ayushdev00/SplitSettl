import { describe, expect, it } from "vitest";
import {
  allocateByWeights,
  buildValidatedExpenseSplits,
  cloneRecurringExpense,
  computeGroupLedger,
  removeMemberFromGroup,
  simplifyDebtsGreedy,
  type ExpenseGroup,
} from "@/lib/group-ledger";
import {
  buildUpiPaymentUri,
  formatWhatsAppGroupSummary,
  isValidUpiId,
} from "@/lib/share-helpers";

describe("Financial Calculation Engine (Integer Paise)", () => {
  it("distributes indivisible remainder paise deterministically without drift", () => {
    const shares = allocateByWeights(10000, [1, 1, 1]);
    expect(shares).toEqual([3334, 3333, 3333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(10000);
  });

  it("rejects mismatched payer totals and mismatched exact splits", () => {
    const badPayers = buildValidatedExpenseSplits({
      totalPaise: 10000,
      payers: [{ memberId: "a", paidPaise: 9000 }],
      participantIds: ["a", "b"],
      splitMethod: "equal",
      exactPaiseByMember: {},
      percentageByMember: {},
      sharesByMember: {},
    });
    expect(badPayers.valid).toBe(false);

    const badExact = buildValidatedExpenseSplits({
      totalPaise: 10000,
      payers: [{ memberId: "a", paidPaise: 10000 }],
      participantIds: ["a", "b"],
      splitMethod: "exact",
      exactPaiseByMember: { a: 4000, b: 5000 },
      percentageByMember: {},
      sharesByMember: {},
    });
    expect(badExact.valid).toBe(false);
  });

  it("validates percentage and share-based splits accurately", () => {
    const pctResult = buildValidatedExpenseSplits({
      totalPaise: 240000,
      payers: [{ memberId: "a", paidPaise: 240000 }],
      participantIds: ["a", "b", "c"],
      splitMethod: "percentage",
      exactPaiseByMember: {},
      percentageByMember: { a: 50, b: 25, c: 25 },
      sharesByMember: {},
    });
    expect(pctResult.valid).toBe(true);
    expect(pctResult.splits).toEqual([
      { memberId: "a", owedPaise: 120000 },
      { memberId: "b", owedPaise: 60000 },
      { memberId: "c", owedPaise: 60000 },
    ]);

    const shareResult = buildValidatedExpenseSplits({
      totalPaise: 30000,
      payers: [
        { memberId: "a", paidPaise: 10000 },
        { memberId: "b", paidPaise: 20000 },
      ],
      participantIds: ["a", "b"],
      splitMethod: "shares",
      exactPaiseByMember: {},
      percentageByMember: {},
      sharesByMember: { a: 2, b: 1 },
    });
    expect(shareResult.valid).toBe(true);
    expect(shareResult.splits).toEqual([
      { memberId: "a", owedPaise: 20000 },
      { memberId: "b", owedPaise: 10000 },
    ]);
  });

  it("simplifies multi-expense group debts while preserving exact net balances", () => {
    const group: ExpenseGroup = {
      id: "g1",
      name: "Test Trip",
      category: "trip",
      members: [
        { id: "a", name: "Aarav" },
        { id: "b", name: "Rahul" },
        { id: "c", name: "Aman" },
      ],
      expenses: [
        {
          id: "e1",
          title: "Dinner",
          category: "Food",
          totalPaise: 30000,
          dateIso: "2026-12-07",
          splitMethod: "equal",
          payers: [{ memberId: "a", paidPaise: 30000 }],
          splits: [
            { memberId: "a", owedPaise: 10000 },
            { memberId: "b", owedPaise: 10000 },
            { memberId: "c", owedPaise: 10000 },
          ],
        },
        {
          id: "e2",
          title: "Cab",
          category: "Travel",
          totalPaise: 15000,
          dateIso: "2026-12-07",
          splitMethod: "equal",
          payers: [{ memberId: "b", paidPaise: 15000 }],
          splits: [
            { memberId: "a", owedPaise: 5000 },
            { memberId: "b", owedPaise: 5000 },
            { memberId: "c", owedPaise: 5000 },
          ],
        },
      ],
      settlements: [],
    };

    const ledger = computeGroupLedger(group);
    expect(ledger.netZeroCheck).toBe(true);
    expect(ledger.totalSpentPaise).toBe(45000);

    // Aarav paid 300, owes 150 => +150; Rahul paid 150, owes 150 => 0; Aman paid 0, owes 150 => -150
    expect(ledger.suggestedTransfers).toEqual([
      {
        fromId: "c",
        fromName: "Aman",
        toId: "a",
        toName: "Aarav",
        amountPaise: 15000,
      },
    ]);

    // Verify transfers preserve net balances
    const transfers = simplifyDebtsGreedy(ledger.memberSummaries);
    const deltaByMember = new Map<string, number>();
    for (const t of transfers) {
      deltaByMember.set(t.fromId, (deltaByMember.get(t.fromId) ?? 0) + t.amountPaise);
      deltaByMember.set(t.toId, (deltaByMember.get(t.toId) ?? 0) - t.amountPaise);
    }
    for (const m of ledger.memberSummaries) {
      expect(m.netPaise + (deltaByMember.get(m.memberId) ?? 0)).toBe(0);
    }
  });

  it("keeps ledger balanced when removing a member with prior expenses", () => {
    const group: ExpenseGroup = {
      id: "g2",
      name: "Roommates",
      category: "roommates",
      members: [
        { id: "a", name: "Priya" },
        { id: "b", name: "Neha" },
        { id: "c", name: "Kabir" },
      ],
      expenses: [
        {
          id: "e1",
          title: "Wi-Fi",
          category: "Utilities",
          totalPaise: 90000,
          dateIso: "2026-12-07",
          splitMethod: "equal",
          payers: [{ memberId: "a", paidPaise: 90000 }],
          splits: [
            { memberId: "a", owedPaise: 30000 },
            { memberId: "b", owedPaise: 30000 },
            { memberId: "c", owedPaise: 30000 },
          ],
        },
      ],
      settlements: [],
    };

    const updated = removeMemberFromGroup(group, "c");
    expect(updated.members).toHaveLength(2);
    const ledger = computeGroupLedger(updated);
    expect(ledger.netZeroCheck).toBe(true);
    expect(ledger.totalSpentPaise).toBe(90000);
    expect(ledger.memberSummaries.find((m) => m.memberId === "a")?.netPaise).toBe(45000);
    expect(ledger.memberSummaries.find((m) => m.memberId === "b")?.netPaise).toBe(-45000);
  });

  it("updates net balances accurately for partial and full manual settlements", () => {
    const group: ExpenseGroup = {
      id: "g3",
      name: "Settlement Test",
      category: "friends",
      members: [
        { id: "a", name: "Aarav" },
        { id: "b", name: "Rahul" },
      ],
      expenses: [
        {
          id: "e1",
          title: "Lunch",
          category: "Food",
          totalPaise: 100000,
          dateIso: "2026-12-07",
          splitMethod: "equal",
          payers: [{ memberId: "a", paidPaise: 100000 }],
          splits: [
            { memberId: "a", owedPaise: 50000 },
            { memberId: "b", owedPaise: 50000 },
          ],
        },
      ],
      settlements: [
        {
          id: "s1",
          fromId: "b",
          toId: "a",
          amountPaise: 20000, // Rahul pays ₹200 of ₹500 owed
          dateIso: "2026-12-07",
          note: "UPI partial",
        },
      ],
    };

    const partialLedger = computeGroupLedger(group);
    expect(partialLedger.netZeroCheck).toBe(true);
    expect(partialLedger.suggestedTransfers).toEqual([
      {
        fromId: "b",
        fromName: "Rahul",
        toId: "a",
        toName: "Aarav",
        amountPaise: 30000,
      },
    ]);

    const fullSettledLedger = computeGroupLedger({
      ...group,
      settlements: [
        ...group.settlements,
        {
          id: "s2",
          fromId: "b",
          toId: "a",
          amountPaise: 30000,
          dateIso: "2026-12-07",
          note: "Cash",
        },
      ],
    });
    expect(fullSettledLedger.netZeroCheck).toBe(true);
    expect(fullSettledLedger.suggestedTransfers).toEqual([]);
  });

  it("clones recurring expenses and generates WhatsApp summaries & UPI URIs", () => {
    const cloned = cloneRecurringExpense(
      {
        id: "e1",
        title: "Rent",
        category: "Utilities",
        totalPaise: 1200000,
        dateIso: "2026-11-01",
        splitMethod: "equal",
        recurrence: "monthly",
        payers: [{ memberId: "a", paidPaise: 1200000 }],
        splits: [
          { memberId: "a", owedPaise: 600000 },
          { memberId: "b", owedPaise: 600000 },
        ],
      },
      "e2",
      "2026-12-01"
    );

    expect(cloned.id).toBe("e2");
    expect(cloned.dateIso).toBe("2026-12-01");
    expect(cloned.totalPaise).toBe(1200000);
    expect(cloned.recurrence).toBe("monthly");

    const summary = formatWhatsAppGroupSummary({
      id: "g",
      name: "Flatmates",
      category: "roommates",
      members: [
        { id: "a", name: "Priya" },
        { id: "b", name: "Neha" },
      ],
      expenses: [cloned],
      settlements: [],
    });
    expect(summary).toContain("*splitsettl. — Flatmates*");
    expect(summary).toContain("Neha → Priya");

    expect(isValidUpiId("priya@okaxis")).toBe(true);
    expect(isValidUpiId("invalid-upi")).toBe(false);

    const uri = buildUpiPaymentUri({
      upiId: "priya@okaxis",
      payeeName: "Priya",
      amountPaise: 600000,
      note: "Rent split",
    });
    expect(uri).toContain("upi://pay?");
    expect(uri).toContain("pa=priya%40okaxis");
    expect(uri).toContain("am=6000.00");
  });
});
