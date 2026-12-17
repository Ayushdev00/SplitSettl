"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import { computeCategoryBreakdown } from "@/lib/budget-analytics";
import type { ParsedExpenseDraft } from "@/lib/expense-assistant";
import {
  buildValidatedExpenseSplits,
  computeGroupLedger,
  type GroupExpense,
  type SplitMethod,
} from "@/lib/group-ledger";
import { appendActivityLog } from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { computePersonalOverview } from "@/lib/personal-metrics";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const EXPENSE_PROMPTS = [
  "I paid ₹2400 for dinner with Rahul, Aman and Rohan, but Aman only had food worth ₹300",
  "Rahul paid 250 and Aman paid 150 for coffee with Aarav and Rohan",
  "Maine 900 diya pizza ke liye with Priya and Kabir",
];

const INSIGHT_PROMPTS = [
  "Who owes whom in this group?",
  "Summarize our spending by category",
  "What is my overall net balance?",
];

/**
 * Native Financial Copilot combining conversational data-grounded Q&A
 * and natural-language expense extraction with explicit confirmation.
 */
export default function SmartAssistantPage() {
  const router = useRouter();
  const { groups, updateGroups } = useLocalGroups();
  const { profile } = useLocalProfile();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [selectedGroupId, setSelectedGroupId] = React.useState<string>(
    groups[0]?.id ?? ""
  );
  const activeGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0];

  const [messages, setMessages] = React.useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Ask me to log an expense in plain English or Hinglish, or ask about your real balances, spending categories, and settlements.",
    },
  ]);
  const [input, setInput] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<ParsedExpenseDraft | null>(null);

  // Confirmation form state
  const [confirmTitle, setConfirmTitle] = React.useState("");
  const [confirmAmountInput, setConfirmAmountInput] = React.useState("");
  const [confirmMethod, setConfirmMethod] = React.useState<SplitMethod>("equal");
  const [confirmPayers, setConfirmPayers] = React.useState<Record<string, string>>(
    {}
  );
  const [confirmExact, setConfirmExact] = React.useState<Record<string, string>>(
    {}
  );
  const [includedMembers, setIncludedMembers] = React.useState<
    Record<string, boolean>
  >({});

  const ledger = React.useMemo(
    () => (activeGroup ? computeGroupLedger(activeGroup) : null),
    [activeGroup]
  );

  const overview = React.useMemo(
    () => computePersonalOverview(groups, profile.displayName, todayIso),
    [groups, profile.displayName, todayIso]
  );

  const topCategory = React.useMemo(() => {
    if (!activeGroup) return null;
    return computeCategoryBreakdown([activeGroup])[0] ?? null;
  }, [activeGroup]);

  const applyDraftToForm = (
    parsed: ParsedExpenseDraft,
    memberList: { id: string; name: string }[]
  ) => {
    setConfirmTitle(parsed.title);
    setConfirmAmountInput((parsed.totalPaise / 100).toString());
    setConfirmMethod(parsed.splitMethod);

    const nextPayers: Record<string, string> = {};
    for (const p of parsed.payers) {
      const match = memberList.find(
        (m) => m.name.toLowerCase() === p.name.toLowerCase()
      );
      if (match) nextPayers[match.id] = (p.paidPaise / 100).toString();
    }
    if (Object.keys(nextPayers).length === 0 && memberList[0]) {
      nextPayers[memberList[0].id] = (parsed.totalPaise / 100).toString();
    }
    setConfirmPayers(nextPayers);

    const nextIncluded: Record<string, boolean> = {};
    const nextExact: Record<string, string> = {};
    for (const part of parsed.participants) {
      const match = memberList.find(
        (m) => m.name.toLowerCase() === part.name.toLowerCase()
      );
      if (match) {
        nextIncluded[match.id] = true;
        if (part.exactPaise !== undefined) {
          nextExact[match.id] = (part.exactPaise / 100).toString();
        }
      }
    }
    if (Object.keys(nextIncluded).length === 0) {
      for (const m of memberList) nextIncluded[m.id] = true;
    }
    setIncludedMembers(nextIncluded);
    setConfirmExact(nextExact);
  };

  const tryAnswerGroundedInsight = (q: string): string | null => {
    if (!activeGroup || !ledger) return null;
    const lower = q.toLowerCase();

    if (/(who owes|settle|settlement|pending|transfer)/.test(lower)) {
      if (ledger.suggestedTransfers.length === 0) {
        return `Everyone in "${activeGroup.name}" is currently settled up (₹0 outstanding).`;
      }
      const list = ledger.suggestedTransfers
        .map(
          (t) =>
            `${t.fromName} → ${t.toName}: ${formatInrFromPaise(t.amountPaise)}`
        )
        .join("; ");
      return `In "${activeGroup.name}", simplified settlements are: ${list}.`;
    }

    if (/(category|categories|spending|spent|how much)/.test(lower) && !/\d/.test(lower)) {
      const cats = computeCategoryBreakdown([activeGroup]);
      if (cats.length === 0) {
        return `"${activeGroup.name}" has no logged expenses yet.`;
      }
      const breakdown = cats
        .map((c) => `${c.category}: ${formatInrFromPaise(c.amountPaise)}`)
        .join(" · ");
      return `"${activeGroup.name}" total spend is ${formatInrFromPaise(
        ledger.totalSpentPaise
      )} across ${activeGroup.expenses.length} expenses (${breakdown}).`;
    }

    if (/(net balance|my balance|overview|summary)/.test(lower) && !/\d/.test(lower)) {
      return `For ${profile.displayName}: net balance is ${formatInrFromPaise(
        overview.netBalancePaise,
        true
      )} (owed to you: ${formatInrFromPaise(
        overview.owedToYouPaise
      )}, you owe: ${formatInrFromPaise(overview.youOwePaise)}).`;
    }

    return null;
  };

  const handleSubmitPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!activeGroup || !trimmed) return;

    setError(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: trimmed },
    ]);
    setInput("");

    // Answer data-grounded analytical queries immediately without fabricating
    const insightAnswer = tryAnswerGroundedInsight(trimmed);
    if (insightAnswer) {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: insightAnswer },
      ]);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/assistant/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          memberNames: activeGroup.members.map((m) => m.name),
        }),
      });
      const data = (await res.json()) as {
        draft?: ParsedExpenseDraft;
        error?: string;
      };
      if (!res.ok || !data.draft) {
        setError(data.error ?? "Unable to parse that expense.");
        return;
      }

      setDraft(data.draft);
      applyDraftToForm(data.draft, activeGroup.members);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: `Prepared a draft for "${data.draft!.title}" (${formatInrFromPaise(
            data.draft!.totalPaise
          )}). Review and confirm the split below before saving.`,
        },
      ]);
    } catch {
      setError("Network error while reaching the assistant endpoint.");
    } finally {
      setLoading(false);
    }
  };

  const totalPaise = Math.round(
    (Number.parseFloat(confirmAmountInput) || 0) * 100
  );
  const participantIds = activeGroup
    ? activeGroup.members.filter((m) => includedMembers[m.id]).map((m) => m.id)
    : [];
  const payers = activeGroup
    ? activeGroup.members
        .map((m) => ({
          memberId: m.id,
          paidPaise: Math.round(
            (Number.parseFloat(confirmPayers[m.id] ?? "0") || 0) * 100
          ),
        }))
        .filter((p) => p.paidPaise > 0)
    : [];
  const exactPaiseByMember: Record<string, number> = {};
  for (const id of participantIds) {
    exactPaiseByMember[id] = Math.round(
      (Number.parseFloat(confirmExact[id] ?? "0") || 0) * 100
    );
  }

  const validation = buildValidatedExpenseSplits({
    totalPaise,
    payers,
    participantIds,
    splitMethod: confirmMethod,
    exactPaiseByMember,
    percentageByMember: {},
    sharesByMember: Object.fromEntries(participantIds.map((id) => [id, 1])),
  });

  const handleConfirmSave = () => {
    if (!activeGroup || !validation.valid) return;
    const newExpense: GroupExpense = {
      id: `exp-ai-${crypto.randomUUID()}`,
      title: confirmTitle.trim() || "Assistant Expense",
      category: draft?.category ?? "General",
      totalPaise,
      dateIso: todayIso,
      splitMethod: confirmMethod,
      payers,
      splits: validation.splits,
    };

    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : { ...g, expenses: [newExpense, ...g.expenses] }
      )
    );
    appendActivityLog({
      type: "expense_added",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Added "${newExpense.title}" via Smart Assistant`,
      amountPaise: totalPaise,
    });
    showToast(`Saved "${newExpense.title}" to ${activeGroup.name}`);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-saved-${Date.now()}`,
        role: "assistant",
        text: `Saved "${newExpense.title}" (${formatInrFromPaise(
          totalPaise
        )}) into ${activeGroup.name}.`,
      },
    ]);
    setDraft(null);
  };

  if (!activeGroup || !ledger) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Financial Copilot
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Log expenses in natural English or Hinglish, or inspect live balances
            and spending summaries grounded in your data.
          </p>
        </div>

        <select
          value={activeGroup.id}
          onChange={(e) => {
            setSelectedGroupId(e.target.value);
            setDraft(null);
          }}
          aria-label="Context group"
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground focus:border-accent focus:outline-none"
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              Context: {g.name}
            </option>
          ))}
        </select>
      </div>

      {/* Grounded Real-Data Snapshot */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] text-muted-foreground">
              {activeGroup.name} Total
            </span>
            <p className="mt-1 font-mono text-lg font-semibold text-foreground tabular-nums">
              {formatInrFromPaise(ledger.totalSpentPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] text-muted-foreground">
              Top Category
            </span>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {topCategory
                ? `${topCategory.category} (${formatInrFromPaise(
                    topCategory.amountPaise
                  )})`
                : "No expenses yet"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] text-muted-foreground">
              Your Overall Net
            </span>
            <p
              className={cn(
                "mt-1 font-mono text-lg font-semibold tabular-nums",
                overview.netBalancePaise >= 0
                  ? "text-positive"
                  : "text-negative"
              )}
            >
              {formatInrFromPaise(overview.netBalancePaise, true)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Conversational Thread */}
        <Card className="flex flex-col lg:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-accent" />
                Conversation
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/groups?group=${activeGroup.id}`)}
              >
                Open Group <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-4">
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "max-w-[88%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed",
                    msg.role === "user"
                      ? "ml-auto bg-accent text-accent-foreground font-medium"
                      : "border border-border bg-background text-foreground"
                  )}
                >
                  {msg.text}
                </div>
              ))}
            </div>

            {/* Prompt Chips */}
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap gap-1.5">
                {[...EXPENSE_PROMPTS.slice(0, 2), ...INSIGHT_PROMPTS].map(
                  (p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSubmitPrompt(p)}
                      className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                    >
                      {p}
                    </button>
                  )
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmitPrompt(input);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Try: "I paid ₹2400 for dinner with Rahul, Aman..."'
                  className="h-10 flex-1 rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                />
                <Button type="submit" disabled={loading || !input.trim()}>
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>

        {/* Draft Confirmation Panel */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">Draft Confirmation</CardTitle>
              {draft && (
                <Badge variant={draft.source === "gemini" ? "accent" : "default"}>
                  <Cpu className="h-3 w-3" />
                  {draft.source === "gemini" ? "Gemini API" : "Local Parser"}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            {!draft ? (
              <p className="py-12 text-center text-xs leading-relaxed text-muted-foreground">
                Describe an expense in the chat to generate a validated draft.
                Nothing is saved until you confirm here.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Title
                    </label>
                    <input
                      type="text"
                      value={confirmTitle}
                      onChange={(e) => setConfirmTitle(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-border bg-background px-2.5 text-xs focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Total (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="0.01"
                      value={confirmAmountInput}
                      onChange={(e) => setConfirmAmountInput(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-border bg-background px-2.5 text-right font-mono text-xs font-semibold tabular-nums focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="divide-y divide-border rounded-xl border border-border bg-background">
                  {activeGroup.members.map((m) => {
                    const isIncluded = !!includedMembers[m.id];
                    const splitEntry = validation.splits.find(
                      (s) => s.memberId === m.id
                    );
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isIncluded}
                            onChange={(e) =>
                              setIncludedMembers((prev) => ({
                                ...prev,
                                [m.id]: e.target.checked,
                              }))
                            }
                          />
                          <span>{m.name}</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            placeholder="Paid"
                            value={confirmPayers[m.id] ?? ""}
                            onChange={(e) =>
                              setConfirmPayers((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            className="w-16 rounded border border-border bg-surface px-1.5 py-1 text-right font-mono text-[11px] tabular-nums"
                          />
                          {confirmMethod === "exact" && isIncluded && (
                            <input
                              type="number"
                              min={0}
                              placeholder="Share"
                              value={confirmExact[m.id] ?? ""}
                              onChange={(e) =>
                                setConfirmExact((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }))
                              }
                              className="w-16 rounded border border-border bg-surface px-1.5 py-1 text-right font-mono text-[11px] tabular-nums"
                            />
                          )}
                          <span className="min-w-[54px] text-right font-mono font-semibold text-foreground tabular-nums">
                            {isIncluded && splitEntry
                              ? formatInrFromPaise(splitEntry.owedPaise)
                              : "₹0"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!validation.valid && validation.validationMessage && (
                  <p className="text-xs text-negative">
                    {validation.validationMessage}
                  </p>
                )}

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDraft(null)}
                    className="flex-1"
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!validation.valid}
                    onClick={handleConfirmSave}
                    className="flex-[2]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Confirm &amp; Save
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
