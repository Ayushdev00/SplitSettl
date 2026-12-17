import { describe, expect, it } from "vitest";
import { parseNaturalExpenseLocal } from "@/lib/expense-assistant";
import { allocateItemizedReceipt, parseReceiptText } from "@/lib/receipt-parser";
import { buildExpensesCsv, computeBudgetMetrics } from "@/lib/budget-analytics";
import { DEFAULT_DEMO_GROUPS } from "@/lib/group-ledger";
import {
  buildWorkspaceBackup,
  parseWorkspaceBackup,
} from "@/lib/workspace-backup";
import {
  computePersonalOverview,
  computeSpendingTrend,
} from "@/lib/personal-metrics";

describe("Smart Assistant, Receipt Parser & Budget Analytics", () => {
  it("parses English exception sentence accurately into paise", () => {
    const draft = parseNaturalExpenseLocal(
      "I paid ₹2400 for dinner with Rahul, Aman and Rohan, but Aman only had food worth ₹300",
      ["Aarav", "Rahul", "Rohan", "Aman"]
    );

    expect(draft.totalPaise).toBe(240000);
    expect(draft.splitMethod).toBe("exact");
    expect(draft.payers[0]).toEqual({ name: "Aarav", paidPaise: 240000 });
    const aman = draft.participants.find((p) => p.name === "Aman");
    expect(aman?.exactPaise).toBe(30000);
    const sumExact = draft.participants.reduce(
      (acc, p) => acc + (p.exactPaise ?? 0),
      0
    );
    expect(sumExact).toBe(240000);
  });

  it("parses multi-payer sentences", () => {
    const draft = parseNaturalExpenseLocal(
      "Rahul paid 250 and Aman paid 150 for coffee with Aarav",
      ["Aarav", "Rahul", "Aman"]
    );
    expect(draft.totalPaise).toBe(40000);
    expect(draft.payers).toEqual([
      { name: "Rahul", paidPaise: 25000 },
      { name: "Aman", paidPaise: 15000 },
    ]);
  });

  it("extracts receipt items, taxes, and allocates tax proportionally", () => {
    const parsed = parseReceiptText(`MEGHANA FOODS
2026-12-07
Paneer Biryani 300.00
Lime Soda 100.00
CGST 20.00
Grand Total 420.00`);

    expect(parsed.merchant).toBe("MEGHANA FOODS");
    expect(parsed.items).toHaveLength(2);
    expect(parsed.taxPaise).toBe(2000);

    const allocation = allocateItemizedReceipt(
      [
        { id: "1", name: "Paneer Biryani", pricePaise: 30000, assignedMemberIds: ["a"] },
        { id: "2", name: "Lime Soda", pricePaise: 10000, assignedMemberIds: ["b"] },
      ],
      2000,
      0,
      ["a", "b"]
    );

    expect(allocation.valid).toBe(true);
    expect(allocation.grandTotalPaise).toBe(42000);
    // Proportional tax: 300:100 split on 2000 paise => 1500 & 500
    expect(allocation.owedByMember.a).toBe(31500);
    expect(allocation.owedByMember.b).toBe(10500);
  });

  it("computes linear budget run-rate and CSV export cleanly", () => {
    const metrics = computeBudgetMetrics(
      300000,
      {
        groupId: "g1",
        limitPaise: 500000,
        startDateIso: "2026-12-01",
        endDateIso: "2026-12-10",
      },
      "2026-12-05"
    );
    expect(metrics.elapsedDays).toBe(5);
    expect(metrics.totalDays).toBe(10);
    expect(metrics.avgDailyPaise).toBe(60000);
    expect(metrics.projectedTotalPaise).toBe(600000);
    expect(metrics.isProjectedOverBudget).toBe(true);

    const csv = buildExpensesCsv(DEFAULT_DEMO_GROUPS);
    expect(csv).toContain("Date,Group,Title,Category,Amount_INR,Split_Method,Payers");
    expect(csv).toContain("Dinner at Meghana Foods");
  });

  it("serializes and validates workspace JSON backups cleanly", () => {
    const payload = buildWorkspaceBackup({
      groups: DEFAULT_DEMO_GROUPS,
      budgetsByGroup: {},
      activity: [],
      exportedAtIso: "2026-12-13T12:00:00.000Z",
    });
    const parsed = parseWorkspaceBackup(JSON.stringify(payload));
    expect(parsed.valid).toBe(true);
    if (parsed.valid) {
      expect(parsed.data.groups).toHaveLength(DEFAULT_DEMO_GROUPS.length);
    }

    const bad = parseWorkspaceBackup("{not-valid");
    expect(bad.valid).toBe(false);
  });

  it("computes personal overview and spending trends from real group data", () => {
    const overview = computePersonalOverview(
      DEFAULT_DEMO_GROUPS,
      "Aarav",
      "2026-12-07"
    );
    // Aarav paid ₹2400, share ₹700 + ₹100 = ₹800 => net +₹1600 (160000 paise)
    expect(overview.netBalancePaise).toBe(160000);
    expect(overview.owedToYouPaise).toBe(160000);
    expect(overview.youOwePaise).toBe(0);
    expect(overview.monthlyPersonalSpendPaise).toBe(80000);

    const trend = computeSpendingTrend(DEFAULT_DEMO_GROUPS, "Aarav", "monthly");
    expect(trend).toHaveLength(1);
    expect(trend[0].label).toBe("2026-12");
    expect(trend[0].personalRupees).toBe(800);
  });
});
