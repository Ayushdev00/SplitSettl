"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Repeat,
  ScanLine,
  Upload,
  X,
} from "lucide-react";
import Tesseract from "tesseract.js";
import {
  buildValidatedExpenseSplits,
  type ExpensePayer,
  type GroupExpense,
  type RecurrenceFrequency,
  type SplitMethod,
} from "@/lib/group-ledger";
import { appendActivityLog } from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { parseReceiptText } from "@/lib/receipt-parser";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useExpenseDrawer } from "@/components/workspace/expense-drawer-context";

const EXPENSE_CATEGORIES = [
  "Food & Dining",
  "Travel & Transport",
  "Rent & Utilities",
  "Groceries",
  "Entertainment",
  "Snacks & Transport",
  "General",
];

const SPLIT_MODES: { id: SplitMethod; label: string }[] = [
  { id: "equal", label: "Equal" },
  { id: "exact", label: "Exact (₹)" },
  { id: "percentage", label: "Percent (%)" },
  { id: "shares", label: "Shares (×)" },
];

function parseRupeesToPaise(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === ".") return 0;
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(100000000, Math.round(parsed * 100));
}

function isDecimalInput(raw: string): boolean {
  return raw === "" || /^\d*\.?\d{0,2}$/.test(raw);
}

/**
 * Slide-out desktop drawer / full-screen mobile sheet for creating or editing expenses,
 * including integrated Tesseract.js receipt OCR pre-fill and real-time split validation.
 */
export function AddExpenseDrawer() {
  const { state, closeDrawer } = useExpenseDrawer();
  const { groups, updateGroups } = useLocalGroups();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  if (!state.open) {
    return null;
  }

  return (
    <AddExpenseDrawerContent
      key={`${state.groupId ?? groups[0]?.id ?? "none"}-${state.editingExpense?.id ?? "new"}`}
      initialGroupId={state.groupId}
      editingExpense={state.editingExpense ?? null}
      todayIso={todayIso}
      groups={groups}
      updateGroups={updateGroups}
      closeDrawer={closeDrawer}
      showToast={showToast}
    />
  );
}

interface InnerProps {
  initialGroupId?: string;
  editingExpense: GroupExpense | null;
  todayIso: string;
  groups: ReturnType<typeof useLocalGroups>["groups"];
  updateGroups: ReturnType<typeof useLocalGroups>["updateGroups"];
  closeDrawer: () => void;
  showToast: (title: string, variant?: "success" | "error") => void;
}

function AddExpenseDrawerContent({
  initialGroupId,
  editingExpense,
  todayIso,
  groups,
  updateGroups,
  closeDrawer,
  showToast,
}: InnerProps) {
  const [groupId, setGroupId] = React.useState<string>(
    initialGroupId && groups.some((g) => g.id === initialGroupId)
      ? initialGroupId
      : groups[0]?.id ?? ""
  );
  const activeGroup = groups.find((g) => g.id === groupId) ?? groups[0];

  const [title, setTitle] = React.useState(editingExpense?.title ?? "");
  const [amountInput, setAmountInput] = React.useState(
    editingExpense ? (editingExpense.totalPaise / 100).toString() : ""
  );
  const [category, setCategory] = React.useState(
    editingExpense?.category ?? "Food & Dining"
  );
  const [dateIso, setDateIso] = React.useState(
    editingExpense?.dateIso ?? todayIso
  );
  const [recurrence, setRecurrence] = React.useState<RecurrenceFrequency>(
    editingExpense?.recurrence ?? "none"
  );
  const [notes, setNotes] = React.useState(editingExpense?.notes ?? "");

  const [multiPayerMode, setMultiPayerMode] = React.useState(
    Boolean(editingExpense && editingExpense.payers.length > 1)
  );
  const [singlePayerId, setSinglePayerId] = React.useState(
    editingExpense?.payers[0]?.memberId ?? ""
  );
  const [multiPayerInputs, setMultiPayerInputs] = React.useState<
    Record<string, string>
  >(() => {
    if (!editingExpense || editingExpense.payers.length <= 1) return {};
    const map: Record<string, string> = {};
    for (const p of editingExpense.payers) {
      map[p.memberId] = (p.paidPaise / 100).toString();
    }
    return map;
  });

  const [splitMethod, setSplitMethod] = React.useState<SplitMethod>(
    editingExpense?.splitMethod ?? "equal"
  );
  const [excludedIds, setExcludedIds] = React.useState<Record<string, boolean>>(
    () => {
      if (!editingExpense || !activeGroup) return {};
      const splitSet = new Set(editingExpense.splits.map((s) => s.memberId));
      const ex: Record<string, boolean> = {};
      for (const m of activeGroup.members) {
        if (!splitSet.has(m.id)) ex[m.id] = true;
      }
      return ex;
    }
  );
  const [exactInputs, setExactInputs] = React.useState<Record<string, string>>(
    () => {
      if (!editingExpense) return {};
      const map: Record<string, string> = {};
      for (const s of editingExpense.splits) {
        map[s.memberId] = (s.owedPaise / 100).toString();
      }
      return map;
    }
  );
  const [pctInputs, setPctInputs] = React.useState<Record<string, string>>({});
  const [shareInputs, setShareInputs] = React.useState<Record<string, string>>(
    {}
  );

  // Integrated receipt scanner inside drawer
  const [showScanner, setShowScanner] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [scanProgress, setScanProgress] = React.useState(0);
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = React.useState<string | null>(
    null
  );
  const [extractedNote, setExtractedNote] = React.useState<string | null>(null);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeDrawer]);

  React.useEffect(() => {
    return () => {
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    };
  }, [receiptPreviewUrl]);

  const effectiveSinglePayerId =
    activeGroup?.members.some((m) => m.id === singlePayerId)
      ? singlePayerId
      : activeGroup?.members[0]?.id ?? "";

  const payers: ExpensePayer[] = React.useMemo(() => {
    if (!activeGroup) return [];
    if (!multiPayerMode) {
      const totalPaise = parseRupeesToPaise(amountInput);
      return effectiveSinglePayerId
        ? [{ memberId: effectiveSinglePayerId, paidPaise: totalPaise }]
        : [];
    }
    return activeGroup.members
      .map((m) => ({
        memberId: m.id,
        paidPaise: parseRupeesToPaise(multiPayerInputs[m.id] ?? ""),
      }))
      .filter((p) => p.paidPaise > 0);
  }, [
    activeGroup,
    multiPayerMode,
    amountInput,
    effectiveSinglePayerId,
    multiPayerInputs,
  ]);

  const effectiveTotalPaise = React.useMemo(() => {
    if (multiPayerMode) {
      return payers.reduce((acc, p) => acc + p.paidPaise, 0);
    }
    return parseRupeesToPaise(amountInput);
  }, [multiPayerMode, payers, amountInput]);

  const participantIds = React.useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.members
      .filter((m) => !excludedIds[m.id])
      .map((m) => m.id);
  }, [activeGroup, excludedIds]);

  const allocation = React.useMemo(() => {
    const exactPaiseByMember: Record<string, number> = {};
    const percentageByMember: Record<string, number> = {};
    const sharesByMember: Record<string, number> = {};

    for (const id of participantIds) {
      exactPaiseByMember[id] = parseRupeesToPaise(exactInputs[id] ?? "");
      percentageByMember[id] = Number.parseFloat(pctInputs[id] ?? "0") || 0;
      const rawShare = shareInputs[id];
      sharesByMember[id] =
        rawShare === undefined ? 1 : Number.parseFloat(rawShare) || 0;
    }

    return buildValidatedExpenseSplits({
      totalPaise: effectiveTotalPaise,
      payers,
      participantIds,
      splitMethod,
      exactPaiseByMember,
      percentageByMember,
      sharesByMember,
    });
  }, [
    effectiveTotalPaise,
    payers,
    participantIds,
    splitMethod,
    exactInputs,
    pctInputs,
    shareInputs,
  ]);

  const handleReceiptFile = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setScanError("Use PNG, JPG, or WEBP up to 8 MB.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setScanError("Receipt image must be smaller than 8 MB.");
      return;
    }
    setScanError(null);
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptPreviewUrl(URL.createObjectURL(file));

    setScanning(true);
    setScanProgress(0);
    try {
      const res = await Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setScanProgress(Math.round(m.progress * 100));
          }
        },
      });
      const parsed = parseReceiptText(res.data.text ?? "");
      if (parsed.merchant) setTitle(parsed.merchant);
      if (parsed.dateIso) setDateIso(parsed.dateIso);
      if (parsed.detectedTotalPaise > 0) {
        setMultiPayerMode(false);
        setAmountInput((parsed.detectedTotalPaise / 100).toString());
      }
      setExtractedNote(
        `Extracted ${parsed.items.length} item(s), total ${formatInrFromPaise(
          parsed.detectedTotalPaise
        )}. Review & confirm values below.`
      );
    } catch {
      setScanError("Could not read receipt text. Please enter values manually.");
    } finally {
      setScanning(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !allocation.valid || effectiveTotalPaise <= 0) return;

    const savedExpense: GroupExpense = {
      id: editingExpense?.id ?? `exp-${crypto.randomUUID()}`,
      title: title.trim() || "Shared Expense",
      category,
      totalPaise: effectiveTotalPaise,
      dateIso: dateIso || todayIso,
      splitMethod,
      payers,
      splits: allocation.splits,
      recurrence,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    if (editingExpense) {
      updateGroups((prev) =>
        prev.map((g) =>
          g.id !== activeGroup.id
            ? g
            : {
                ...g,
                expenses: g.expenses.map((item) =>
                  item.id === editingExpense.id ? savedExpense : item
                ),
              }
        )
      );
      appendActivityLog({
        type: "expense_edited",
        groupId: activeGroup.id,
        groupName: activeGroup.name,
        summary: `Updated "${savedExpense.title}" (${savedExpense.splitMethod})`,
        amountPaise: savedExpense.totalPaise,
      });
      showToast(`Updated "${savedExpense.title}"`);
    } else {
      updateGroups((prev) =>
        prev.map((g) =>
          g.id !== activeGroup.id
            ? g
            : { ...g, expenses: [savedExpense, ...g.expenses] }
        )
      );
      appendActivityLog({
        type: "expense_added",
        groupId: activeGroup.id,
        groupName: activeGroup.name,
        summary: `Added "${savedExpense.title}" (${savedExpense.splitMethod})`,
        amountPaise: savedExpense.totalPaise,
      });
      showToast(
        `Added "${savedExpense.title}" (${formatInrFromPaise(
          savedExpense.totalPaise
        )})`
      );
    }

    closeDrawer();
  };

  if (!activeGroup) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-drawer-title"
        onClick={closeDrawer}
      >
        <motion.div
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full flex-col border-l border-border bg-surface shadow-2xl sm:max-w-xl"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2
                id="expense-drawer-title"
                className="text-base font-semibold text-foreground"
              >
                {editingExpense ? "Edit Expense" : "Add Expense"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Integer paise precision · Instant balance update
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!editingExpense && (
                <Button
                  type="button"
                  variant={showScanner ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setShowScanner((prev) => !prev)}
                >
                  <ScanLine className="h-3.5 w-3.5 text-accent" />
                  Scan Bill
                </Button>
              )}
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close expense drawer"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-elevated hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <form
            onSubmit={handleSave}
            className="flex flex-1 flex-col overflow-y-auto px-5 py-5 sm:px-6"
          >
            <div className="flex-1 space-y-5">
              {/* Inline Receipt OCR Strip */}
              {showScanner && (
                <div className="space-y-3 rounded-2xl border border-dashed border-border-strong bg-background p-4">
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleReceiptFile(f);
                    }}
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 py-2 text-center"
                  >
                    <Upload className="h-5 w-5 text-accent" />
                    <span className="text-xs font-medium text-foreground">
                      Drop a receipt photo here or click to upload
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      PNG, JPG, WEBP · Runs locally with Tesseract.js
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleReceiptFile(f);
                      }}
                      className="sr-only"
                    />
                  </label>

                  {scanning && (
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                        Reading receipt...
                      </span>
                      <span className="font-mono">{scanProgress}%</span>
                    </div>
                  )}

                  {scanError && (
                    <p className="text-xs text-negative">{scanError}</p>
                  )}

                  {extractedNote && (
                    <div className="flex items-start gap-2 rounded-xl border border-accent/30 bg-accent-muted p-2.5 text-xs text-foreground">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                      <span>{extractedNote}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Prominent Amount Input */}
              <div className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {multiPayerMode ? "Total (auto-summed)" : "Total Amount"}
                  </span>
                  <Badge variant="default">INR (₹)</Badge>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold text-muted-foreground">
                    ₹
                  </span>
                  <input
                    id="drawer-expense-amount"
                    type="text"
                    inputMode="decimal"
                    readOnly={multiPayerMode}
                    autoFocus={!editingExpense}
                    placeholder="0.00"
                    aria-label="Expense amount in INR"
                    value={
                      multiPayerMode
                        ? (effectiveTotalPaise / 100).toString()
                        : amountInput
                    }
                    onChange={(e) => {
                      if (isDecimalInput(e.target.value)) {
                        setAmountInput(e.target.value);
                      }
                    }}
                    className={cn(
                      "w-full bg-transparent font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-muted-foreground/40 focus:outline-none tabular-nums",
                      multiPayerMode && "opacity-80"
                    )}
                  />
                </div>
              </div>

              {/* Description + Group */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="drawer-expense-title"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Description
                  </label>
                  <input
                    id="drawer-expense-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Dinner, Cab, Rent"
                    maxLength={60}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="drawer-expense-group"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Group
                  </label>
                  <select
                    id="drawer-expense-group"
                    value={activeGroup.id}
                    disabled={Boolean(editingExpense)}
                    onChange={(e) => {
                      setGroupId(e.target.value);
                      setSinglePayerId("");
                      setMultiPayerInputs({});
                      setExcludedIds({});
                      setExactInputs({});
                    }}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Category, Date, Recurrence */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="drawer-expense-category"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Category
                  </label>
                  <select
                    id="drawer-expense-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="drawer-expense-date"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Date
                  </label>
                  <input
                    id="drawer-expense-date"
                    type="date"
                    value={dateIso}
                    onChange={(e) => setDateIso(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="drawer-expense-recurrence"
                    className="mb-1.5 flex items-center gap-1 text-xs font-medium text-muted-foreground"
                  >
                    <Repeat className="h-3 w-3 text-accent" />
                    Repeat
                  </label>
                  <select
                    id="drawer-expense-recurrence"
                    value={recurrence}
                    onChange={(e) =>
                      setRecurrence(e.target.value as RecurrenceFrequency)
                    }
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                  >
                    <option value="none">One-time</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>

              {/* Who Paid */}
              <div className="rounded-2xl border border-border bg-background p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    Paid by
                  </span>
                  <button
                    type="button"
                    onClick={() => setMultiPayerMode((prev) => !prev)}
                    className="text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    {multiPayerMode
                      ? "Switch to single payer"
                      : "Multiple people paid?"}
                  </button>
                </div>

                {!multiPayerMode ? (
                  <div className="flex flex-wrap gap-2">
                    {activeGroup.members.map((m) => {
                      const active = m.id === effectiveSinglePayerId;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSinglePayerId(m.id)}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "border-accent bg-accent-muted text-foreground"
                              : "border-border bg-surface text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <MemberAvatar name={m.name} size="xs" />
                          <span>{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeGroup.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-border bg-surface px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <MemberAvatar name={m.name} size="xs" />
                          <span className="truncate text-xs font-medium text-foreground">
                            {m.name}
                          </span>
                        </div>
                        <div className="relative flex items-center">
                          <span className="pointer-events-none absolute left-2 font-mono text-[11px] text-muted-foreground">
                            ₹
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="0"
                            aria-label={`Amount paid by ${m.name}`}
                            value={multiPayerInputs[m.id] ?? ""}
                            onChange={(e) => {
                              if (isDecimalInput(e.target.value)) {
                                setMultiPayerInputs((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }));
                              }
                            }}
                            className="w-20 rounded border border-border bg-background py-1 pl-5 pr-2 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Split Mode & Live Split Preview */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    Split between ({participantIds.length} selected)
                  </span>
                </div>

                <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-background p-1">
                  {SPLIT_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSplitMethod(m.id)}
                      className={cn(
                        "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        splitMethod === m.id
                          ? "bg-surface-elevated text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-border rounded-2xl border border-border bg-background">
                  {activeGroup.members.map((m) => {
                    const included = !excludedIds[m.id];
                    const splitRow = allocation.splits.find(
                      (s) => s.memberId === m.id
                    );

                    return (
                      <div
                        key={m.id}
                        className={cn(
                          "flex items-center justify-between gap-2 px-3.5 py-2.5",
                          !included && "opacity-50"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExcludedIds((prev) => ({
                              ...prev,
                              [m.id]: !prev[m.id],
                            }))
                          }
                          className="flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <span
                            className={cn(
                              "flex h-4 w-4 items-center justify-center rounded border",
                              included
                                ? "border-accent bg-accent text-accent-foreground"
                                : "border-border bg-surface"
                            )}
                          >
                            {included && <Check className="h-3 w-3" />}
                          </span>
                          <MemberAvatar name={m.name} size="xs" />
                          <span className="text-sm font-medium text-foreground">
                            {m.name}
                          </span>
                        </button>

                        <div className="flex items-center gap-2">
                          {included && splitMethod === "exact" && (
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0"
                              value={exactInputs[m.id] ?? ""}
                              onChange={(e) => {
                                if (isDecimalInput(e.target.value)) {
                                  setExactInputs((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }));
                                }
                              }}
                              aria-label={`Exact share for ${m.name}`}
                              className="w-20 rounded border border-border bg-surface px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none"
                            />
                          )}
                          {included && splitMethod === "percentage" && (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0"
                                value={pctInputs[m.id] ?? ""}
                                onChange={(e) =>
                                  setPctInputs((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Percentage for ${m.name}`}
                                className="w-16 rounded border border-border bg-surface px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none"
                              />
                              <span className="text-xs text-muted-foreground">%</span>
                            </div>
                          )}
                          {included && splitMethod === "shares" && (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={20}
                                value={shareInputs[m.id] ?? "1"}
                                onChange={(e) =>
                                  setShareInputs((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Share weight for ${m.name}`}
                                className="w-14 rounded border border-border bg-surface px-2 py-1 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none"
                              />
                              <span className="text-xs text-muted-foreground">×</span>
                            </div>
                          )}

                          <span className="min-w-[68px] text-right font-mono text-xs font-semibold text-foreground tabular-nums">
                            {included && splitRow
                              ? formatInrFromPaise(splitRow.owedPaise)
                              : "₹0"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label
                  htmlFor="drawer-expense-notes"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Notes (optional)
                </label>
                <input
                  id="drawer-expense-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Bill number, table note, or context..."
                  maxLength={120}
                  className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              {!allocation.valid && allocation.validationMessage && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2.5 text-xs text-negative"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{allocation.validationMessage}</span>
                </div>
              )}
            </div>

            {/* Sticky Footer Summary & Save */}
            <div className="mt-6 border-t border-border pt-4">
              <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {activeGroup.name} · {participantIds.length} participant
                  {participantIds.length === 1 ? "" : "s"}
                </span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatInrFromPaise(effectiveTotalPaise)}
                </span>
              </div>
              <div className="flex gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeDrawer}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!allocation.valid || effectiveTotalPaise <= 0}
                  className="flex-[2]"
                >
                  {editingExpense ? "Save Changes" : "Save Expense"}
                </Button>
              </div>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
