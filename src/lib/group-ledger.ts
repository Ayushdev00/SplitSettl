export type GroupCategory =
  | "friends"
  | "trip"
  | "roommates"
  | "college"
  | "couple"
  | "family"
  | "custom";

export type SplitMethod = "equal" | "exact" | "percentage" | "shares";

export type RecurrenceFrequency = "none" | "weekly" | "monthly";

export interface GroupMember {
  id: string;
  name: string;
}

export interface ExpensePayer {
  memberId: string;
  paidPaise: number;
}

export interface ExpenseSplitEntry {
  memberId: string;
  owedPaise: number;
}

export interface GroupExpense {
  id: string;
  title: string;
  category: string;
  totalPaise: number;
  dateIso: string;
  splitMethod: SplitMethod;
  payers: ExpensePayer[];
  splits: ExpenseSplitEntry[];
  recurrence?: RecurrenceFrequency;
  notes?: string;
}

export interface RecordedSettlement {
  id: string;
  fromId: string;
  toId: string;
  amountPaise: number;
  dateIso: string;
  note?: string;
}

export interface ExpenseGroup {
  id: string;
  name: string;
  category: GroupCategory;
  members: GroupMember[];
  expenses: GroupExpense[];
  settlements: RecordedSettlement[];
  isDemoPreset?: boolean;
  shareCode?: string;
}

export interface MemberLedgerSummary {
  memberId: string;
  name: string;
  initials: string;
  totalPaidPaise: number;
  totalOwedPaise: number;
  /** Positive = owed to this member; Negative = this member owes the group. */
  netPaise: number;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amountPaise: number;
}

export interface GroupLedgerResult {
  totalSpentPaise: number;
  memberSummaries: MemberLedgerSummary[];
  suggestedTransfers: SettlementTransfer[];
  netZeroCheck: boolean;
}

export interface AllocationResult {
  valid: boolean;
  validationMessage: string | null;
  splits: ExpenseSplitEntry[];
}

/**
 * Derives up to 2 uppercase initials from a participant's display name.
 */
export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Allocates integer minor units (paise) deterministically across weighted buckets
 * so that sum(allocated) always equals totalPaise with zero floating-point drift.
 */
export function allocateByWeights(totalPaise: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0 || totalPaise <= 0) {
    return weights.map(() => 0);
  }

  const baseShares = weights.map((w) => Math.floor((totalPaise * w) / totalWeight));
  let remainder = totalPaise - baseShares.reduce((acc, s) => acc + s, 0);

  for (let i = 0; i < baseShares.length && remainder > 0; i++) {
    if (weights[i] > 0) {
      baseShares[i] += 1;
      remainder -= 1;
    }
  }

  return baseShares;
}

/**
 * Validates payers & split inputs and produces integer-paise expense split entries.
 */
export function buildValidatedExpenseSplits(params: {
  totalPaise: number;
  payers: ExpensePayer[];
  participantIds: string[];
  splitMethod: SplitMethod;
  exactPaiseByMember: Record<string, number>;
  percentageByMember: Record<string, number>;
  sharesByMember: Record<string, number>;
}): AllocationResult {
  const {
    totalPaise,
    payers,
    participantIds,
    splitMethod,
    exactPaiseByMember,
    percentageByMember,
    sharesByMember,
  } = params;

  if (totalPaise <= 0) {
    return {
      valid: false,
      validationMessage: "Expense amount must be greater than ₹0.",
      splits: [],
    };
  }

  const paidSum = payers.reduce((acc, p) => acc + Math.max(0, p.paidPaise), 0);
  if (paidSum !== totalPaise) {
    const diff = totalPaise - paidSum;
    const label = diff > 0 ? "short by" : "over by";
    return {
      valid: false,
      validationMessage: `Payer contributions are ${label} ₹${(Math.abs(diff) / 100).toFixed(2)}.`,
      splits: [],
    };
  }

  if (participantIds.length === 0) {
    return {
      valid: false,
      validationMessage: "Select at least one member to split this expense.",
      splits: [],
    };
  }

  let owedAmounts: number[] = [];
  let validationMessage: string | null = null;

  if (splitMethod === "equal") {
    owedAmounts = allocateByWeights(
      totalPaise,
      participantIds.map(() => 1)
    );
  } else if (splitMethod === "exact") {
    owedAmounts = participantIds.map((id) =>
      Math.max(0, Math.round(exactPaiseByMember[id] ?? 0))
    );
    const exactSum = owedAmounts.reduce((acc, v) => acc + v, 0);
    if (exactSum !== totalPaise) {
      const diff = totalPaise - exactSum;
      const label = diff > 0 ? "short by" : "over by";
      validationMessage = `Exact split amounts are ${label} ₹${(Math.abs(diff) / 100).toFixed(2)}.`;
    }
  } else if (splitMethod === "percentage") {
    const pcts = participantIds.map((id) =>
      Math.max(0, percentageByMember[id] ?? 0)
    );
    const pctSum = pcts.reduce((acc, v) => acc + v, 0);
    if (Math.abs(pctSum - 100) > 0.01) {
      validationMessage = `Percentages currently total ${pctSum.toFixed(0)}% (must equal 100%).`;
    }
    owedAmounts = allocateByWeights(totalPaise, pcts);
  } else if (splitMethod === "shares") {
    const weights = participantIds.map((id) =>
      Math.max(0, sharesByMember[id] ?? 0)
    );
    const weightSum = weights.reduce((acc, v) => acc + v, 0);
    if (weightSum <= 0) {
      validationMessage = "At least one participant needs a positive share weight.";
    }
    owedAmounts = allocateByWeights(totalPaise, weights);
  }

  const splits: ExpenseSplitEntry[] = participantIds.map((memberId, idx) => ({
    memberId,
    owedPaise: owedAmounts[idx] ?? 0,
  }));

  const allocatedSum = splits.reduce((acc, s) => acc + s.owedPaise, 0);
  const valid = validationMessage === null && allocatedSum === totalPaise;

  return {
    valid,
    validationMessage,
    splits,
  };
}

/**
 * Greedy debt simplification: matches largest debtor with largest creditor iteratively.
 * Reduces transfer steps while preserving exact net balances across the group.
 */
export function simplifyDebtsGreedy(
  summaries: MemberLedgerSummary[]
): SettlementTransfer[] {
  const debtors = summaries
    .filter((s) => s.netPaise < 0)
    .map((s) => ({
      id: s.memberId,
      name: s.name,
      remaining: Math.abs(s.netPaise),
    }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = summaries
    .filter((s) => s.netPaise > 0)
    .map((s) => ({
      id: s.memberId,
      name: s.name,
      remaining: s.netPaise,
    }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.min(debtor.remaining, creditor.remaining);

    if (settleAmount > 0) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: creditor.id,
        toName: creditor.name,
        amountPaise: settleAmount,
      });
    }

    debtor.remaining -= settleAmount;
    creditor.remaining -= settleAmount;

    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;
  }

  return transfers;
}

/**
 * Aggregates every expense and recorded settlement in a group into cumulative net balances.
 */
export function computeGroupLedger(group: ExpenseGroup): GroupLedgerResult {
  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();
  const settlementDeltaMap = new Map<string, number>();

  for (const m of group.members) {
    paidMap.set(m.id, 0);
    owedMap.set(m.id, 0);
    settlementDeltaMap.set(m.id, 0);
  }

  let totalSpentPaise = 0;

  for (const exp of group.expenses) {
    totalSpentPaise += exp.totalPaise;
    for (const p of exp.payers) {
      paidMap.set(p.memberId, (paidMap.get(p.memberId) ?? 0) + p.paidPaise);
    }
    for (const s of exp.splits) {
      owedMap.set(s.memberId, (owedMap.get(s.memberId) ?? 0) + s.owedPaise);
    }
  }

  for (const st of group.settlements) {
    settlementDeltaMap.set(
      st.fromId,
      (settlementDeltaMap.get(st.fromId) ?? 0) + st.amountPaise
    );
    settlementDeltaMap.set(
      st.toId,
      (settlementDeltaMap.get(st.toId) ?? 0) - st.amountPaise
    );
  }

  const memberSummaries: MemberLedgerSummary[] = group.members.map((m, idx) => {
    const displayName = m.name.trim() || `Member ${idx + 1}`;
    const totalPaidPaise = paidMap.get(m.id) ?? 0;
    const totalOwedPaise = owedMap.get(m.id) ?? 0;
    const settleDelta = settlementDeltaMap.get(m.id) ?? 0;

    return {
      memberId: m.id,
      name: displayName,
      initials: getInitials(displayName),
      totalPaidPaise,
      totalOwedPaise,
      netPaise: totalPaidPaise - totalOwedPaise + settleDelta,
    };
  });

  const netSum = memberSummaries.reduce((acc, s) => acc + s.netPaise, 0);
  const netZeroCheck = netSum === 0;

  return {
    totalSpentPaise,
    memberSummaries,
    suggestedTransfers: netZeroCheck ? simplifyDebtsGreedy(memberSummaries) : [],
    netZeroCheck,
  };
}

/**
 * Removes a member from a group while keeping every remaining expense and settlement
 * mathematically balanced (sum(payers) === totalPaise === sum(splits)).
 */
export function removeMemberFromGroup(
  group: ExpenseGroup,
  memberId: string
): ExpenseGroup {
  if (group.members.length <= 2) {
    return group;
  }

  const nextMembers = group.members.filter((m) => m.id !== memberId);
  const nextSettlements = group.settlements.filter(
    (s) => s.fromId !== memberId && s.toId !== memberId
  );

  const nextExpenses: GroupExpense[] = [];

  for (const exp of group.expenses) {
    const remainingPayers = exp.payers.filter((p) => p.memberId !== memberId);
    const remainingSplits = exp.splits.filter((s) => s.memberId !== memberId);

    // If no payers or no split participants remain, drop the expense cleanly
    if (remainingPayers.length === 0 || remainingSplits.length === 0) {
      continue;
    }

    const nextTotalPaise = remainingPayers.reduce(
      (acc, p) => acc + p.paidPaise,
      0
    );

    if (nextTotalPaise <= 0) {
      continue;
    }

    // Re-allocate total across remaining participants proportionally to preserve split ratios
    const weights = remainingSplits.map((s) => Math.max(1, s.owedPaise));
    const reallocated = allocateByWeights(nextTotalPaise, weights);

    nextExpenses.push({
      ...exp,
      totalPaise: nextTotalPaise,
      payers: remainingPayers,
      splits: remainingSplits.map((s, idx) => ({
        memberId: s.memberId,
        owedPaise: reallocated[idx] ?? 0,
      })),
    });
  }

  return {
    ...group,
    members: nextMembers,
    expenses: nextExpenses,
    settlements: nextSettlements,
  };
}

/**
 * Clones a recurring expense for a new occurrence date while preserving payers and split entries.
 */
export function cloneRecurringExpense(
  expense: GroupExpense,
  nextId: string,
  nextDateIso: string
): GroupExpense {
  return {
    ...expense,
    id: nextId,
    dateIso: nextDateIso,
    payers: expense.payers.map((p) => ({ ...p })),
    splits: expense.splits.map((s) => ({ ...s })),
  };
}

export const DEFAULT_DEMO_GROUPS: ExpenseGroup[] = [
  {
    id: "group-dinner-crew",
    name: "Weekend Dinner & Chai",
    category: "friends",
    isDemoPreset: true,
    members: [
      { id: "aarav", name: "Aarav" },
      { id: "rahul", name: "Rahul" },
      { id: "rohan", name: "Rohan" },
      { id: "aman", name: "Aman" },
    ],
    expenses: [
      {
        id: "exp-dinner-1",
        title: "Dinner at Meghana Foods",
        category: "Food & Dining",
        totalPaise: 240000,
        dateIso: "2026-12-06",
        splitMethod: "exact",
        payers: [{ memberId: "aarav", paidPaise: 240000 }],
        splits: [
          { memberId: "aarav", owedPaise: 70000 },
          { memberId: "rahul", owedPaise: 70000 },
          { memberId: "rohan", owedPaise: 70000 },
          { memberId: "aman", owedPaise: 30000 },
        ],
      },
      {
        id: "exp-chai-2",
        title: "Filter Coffee & Auto",
        category: "Snacks & Transport",
        totalPaise: 40000,
        dateIso: "2026-12-07",
        splitMethod: "equal",
        payers: [
          { memberId: "rahul", paidPaise: 25000 },
          { memberId: "aman", paidPaise: 15000 },
        ],
        splits: [
          { memberId: "aarav", owedPaise: 10000 },
          { memberId: "rahul", owedPaise: 10000 },
          { memberId: "rohan", owedPaise: 10000 },
          { memberId: "aman", owedPaise: 10000 },
        ],
      },
    ],
    settlements: [],
  },
  {
    id: "group-koramangala-flat",
    name: "Koramangala Flat 4B",
    category: "roommates",
    isDemoPreset: true,
    members: [
      { id: "priya", name: "Priya" },
      { id: "neha", name: "Neha" },
      { id: "kabir", name: "Kabir" },
    ],
    expenses: [
      {
        id: "exp-wifi-1",
        title: "ACT Fibernet & Electricity",
        category: "Utilities",
        totalPaise: 564000,
        dateIso: "2026-12-01",
        splitMethod: "equal",
        recurrence: "monthly",
        payers: [
          { memberId: "priya", paidPaise: 384000 },
          { memberId: "neha", paidPaise: 180000 },
        ],
        splits: [
          { memberId: "priya", owedPaise: 188000 },
          { memberId: "neha", owedPaise: 188000 },
          { memberId: "kabir", owedPaise: 188000 },
        ],
      },
      {
        id: "exp-groceries-2",
        title: "Weekly Groceries",
        category: "Groceries",
        totalPaise: 120000,
        dateIso: "2026-12-05",
        splitMethod: "equal",
        payers: [{ memberId: "kabir", paidPaise: 120000 }],
        splits: [
          { memberId: "priya", owedPaise: 40000 },
          { memberId: "neha", owedPaise: 40000 },
          { memberId: "kabir", owedPaise: 40000 },
        ],
      },
    ],
    settlements: [],
  },
];
