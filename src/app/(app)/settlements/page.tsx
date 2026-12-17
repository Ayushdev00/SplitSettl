"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  HandCoins,
  QrCode,
  Share2,
  Trash2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  computeGroupLedger,
  type RecordedSettlement,
  type SettlementTransfer,
} from "@/lib/group-ledger";
import { appendActivityLog } from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { findPersonaMemberId } from "@/lib/personal-metrics";
import {
  buildUpiPaymentUri,
  formatWhatsAppGroupSummary,
  isValidUpiId,
} from "@/lib/share-helpers";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

function isDecimalInput(raw: string): boolean {
  return raw === "" || /^\d*\.?\d{0,2}$/.test(raw);
}

/**
 * Redesigned Settlement Manager with outstanding balance overview, incoming vs outgoing
 * visual flows, UPI QR helper, manual settlement recording, and confirmation dialogs.
 */
export default function SettlementsPage() {
  const { groups, updateGroups } = useLocalGroups();
  const { profile } = useLocalProfile();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [selectedGroupId, setSelectedGroupId] = React.useState<string>(
    groups[0]?.id ?? ""
  );
  const activeGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0];

  const [fromId, setFromId] = React.useState<string>("");
  const [toId, setToId] = React.useState<string>("");
  const [amountInput, setAmountInput] = React.useState<string>("");
  const [noteInput, setNoteInput] = React.useState<string>("UPI");
  const [dateInput, setDateInput] = React.useState<string>(todayIso);
  const [upiModalTransfer, setUpiModalTransfer] =
    React.useState<SettlementTransfer | null>(null);
  const [upiIdInput, setUpiIdInput] = React.useState<string>(profile.upiId || "");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmRemoveSettlement, setConfirmRemoveSettlement] =
    React.useState<RecordedSettlement | null>(null);

  const ledger = React.useMemo(
    () => (activeGroup ? computeGroupLedger(activeGroup) : null),
    [activeGroup]
  );

  if (!activeGroup || !ledger) return null;

  const myId = findPersonaMemberId(activeGroup, profile.displayName);
  const mySummary = myId
    ? ledger.memberSummaries.find((m) => m.memberId === myId)
    : undefined;

  const totalOutstandingPaise = ledger.suggestedTransfers.reduce(
    (acc, t) => acc + t.amountPaise,
    0
  );
  const owedToYouPaise =
    mySummary && mySummary.netPaise > 0 ? mySummary.netPaise : 0;
  const youOwePaise =
    mySummary && mySummary.netPaise < 0 ? Math.abs(mySummary.netPaise) : 0;

  const defaultFrom =
    ledger.suggestedTransfers[0]?.fromId ?? activeGroup.members[0]?.id ?? "";
  const effectiveFromId = activeGroup.members.some((m) => m.id === fromId)
    ? fromId
    : defaultFrom;

  const defaultTo =
    ledger.suggestedTransfers[0]?.toId ??
    activeGroup.members.find((m) => m.id !== effectiveFromId)?.id ??
    "";
  const effectiveToId =
    activeGroup.members.some((m) => m.id === toId) && toId !== effectiveFromId
      ? toId
      : activeGroup.members.find((m) => m.id !== effectiveFromId)?.id ??
        defaultTo;

  const memberNameMap = new Map(
    activeGroup.members.map((m, idx) => [
      m.id,
      m.name.trim() || `Member ${idx + 1}`,
    ])
  );

  const recordSettlement = (
    payerId: string,
    recipientId: string,
    amountPaise: number,
    dateIso: string,
    note?: string
  ) => {
    setFormError(null);
    if (!payerId || !recipientId || payerId === recipientId) {
      setFormError("Payer and recipient must be two different people.");
      return;
    }
    if (amountPaise <= 0) {
      setFormError("Enter a settlement amount greater than ₹0.");
      return;
    }

    const entry: RecordedSettlement = {
      id: `stl-${crypto.randomUUID()}`,
      fromId: payerId,
      toId: recipientId,
      amountPaise,
      dateIso: dateIso || todayIso,
      ...(note?.trim() ? { note: note.trim() } : {}),
    };

    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : { ...g, settlements: [entry, ...g.settlements] }
      )
    );
    appendActivityLog({
      type: "settlement_recorded",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `${memberNameMap.get(payerId) ?? "Member"} paid ${
        memberNameMap.get(recipientId) ?? "Member"
      }${entry.note ? ` (${entry.note})` : ""}`,
      amountPaise,
    });
    showToast(
      `Recorded ${formatInrFromPaise(amountPaise)} (${memberNameMap.get(payerId)} → ${memberNameMap.get(recipientId)})`
    );
    setAmountInput("");
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseFloat(amountInput);
    const amountPaise = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    recordSettlement(
      effectiveFromId,
      effectiveToId,
      amountPaise,
      dateInput,
      noteInput
    );
  };

  const handleConfirmDeleteSettlement = () => {
    if (!confirmRemoveSettlement) return;
    const target = confirmRemoveSettlement;
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : {
              ...g,
              settlements: g.settlements.filter((s) => s.id !== target.id),
            }
      )
    );
    appendActivityLog({
      type: "settlement_removed",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Removed settlement (${memberNameMap.get(target.fromId) ?? "Member"} → ${memberNameMap.get(target.toId) ?? "Member"})`,
      amountPaise: target.amountPaise,
    });
    setConfirmRemoveSettlement(null);
    showToast("Settlement entry removed");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Record Payments &amp; Settle Up
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Clear balances using simplified transfers, generate UPI QR codes, or
            log manual payments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  formatWhatsAppGroupSummary(activeGroup)
                );
                showToast("Copied shareable settlement summary");
              } catch {
                showToast("Could not copy summary", "error");
              }
            }}
          >
            <Share2 className="h-3.5 w-3.5 text-accent" />
            Share Summary
          </Button>

          <select
            value={activeGroup.id}
            onChange={(e) => {
              setSelectedGroupId(e.target.value);
              setFromId("");
              setToId("");
              setUpiModalTransfer(null);
              setFormError(null);
            }}
            aria-label="Select group for settlements"
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground focus:border-accent focus:outline-none"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Outstanding Balance Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <span className="text-xs text-muted-foreground">
              Total Group Outstanding
            </span>
            <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {formatInrFromPaise(totalOutstandingPaise)}
            </p>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {ledger.suggestedTransfers.length} simplified transfer
              {ledger.suggestedTransfers.length === 1 ? "" : "s"}
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <span className="text-xs text-muted-foreground">
              Incoming to {profile.displayName}
            </span>
            <p className="mt-2 font-mono text-2xl font-semibold text-positive tabular-nums">
              {formatInrFromPaise(owedToYouPaise)}
            </p>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Amount owed to you in this group
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <span className="text-xs text-muted-foreground">
              Outgoing from {profile.displayName}
            </span>
            <p className="mt-2 font-mono text-2xl font-semibold text-negative tabular-nums">
              {formatInrFromPaise(youOwePaise)}
            </p>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Amount you owe in this group
            </span>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Simplified Recommendations + Payment History */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader className="border-b border-border pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">
                  Suggested Transfers ({ledger.suggestedTransfers.length})
                </CardTitle>
                {ledger.netZeroCheck && <Badge variant="accent">Balanced</Badge>}
              </div>
            </CardHeader>

            <CardContent className="space-y-3 pt-4">
              {ledger.suggestedTransfers.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title={`All settled in ${activeGroup.name}`}
                  description="No pending settlements remain for this group."
                />
              ) : (
                ledger.suggestedTransfers.map((t) => {
                  const isIncomingToMe =
                    myId !== null && t.toId === myId;
                  const isOutgoingFromMe =
                    myId !== null && t.fromId === myId;

                  return (
                    <div
                      key={`${t.fromId}-${t.toId}`}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background p-4",
                        isIncomingToMe
                          ? "border-accent/30"
                          : isOutgoingFromMe
                          ? "border-negative/30"
                          : "border-border"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <MemberAvatar name={t.fromName} size="sm" />
                          <span className="text-sm font-semibold text-foreground">
                            {t.fromName}
                          </span>
                        </div>
                        <ArrowRight className="h-4 w-4 text-accent" />
                        <div className="flex items-center gap-2">
                          <MemberAvatar name={t.toName} size="sm" />
                          <span className="text-sm font-semibold text-foreground">
                            {t.toName}
                          </span>
                        </div>
                        {isIncomingToMe && (
                          <Badge variant="accent">Incoming</Badge>
                        )}
                        {isOutgoingFromMe && (
                          <Badge variant="negative">Outgoing</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "mr-1 font-mono text-sm font-semibold tabular-nums",
                            isOutgoingFromMe ? "text-negative" : "text-positive"
                          )}
                        >
                          {formatInrFromPaise(t.amountPaise)}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setUpiModalTransfer((prev) =>
                              prev &&
                              prev.fromId === t.fromId &&
                              prev.toId === t.toId
                                ? null
                                : t
                            )
                          }
                        >
                          <QrCode className="h-3.5 w-3.5 text-accent" />
                          UPI QR
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setFromId(t.fromId);
                            setToId(t.toId);
                            setAmountInput((t.amountPaise / 100).toString());
                          }}
                        >
                          Fill
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            recordSettlement(
                              t.fromId,
                              t.toId,
                              t.amountPaise,
                              todayIso,
                              noteInput || "UPI"
                            )
                          }
                        >
                          Mark Settled
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}

              {upiModalTransfer && (
                <div className="rounded-2xl border border-accent/40 bg-background p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      UPI QR: {upiModalTransfer.fromName} →{" "}
                      {upiModalTransfer.toName} (
                      {formatInrFromPaise(upiModalTransfer.amountPaise)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setUpiModalTransfer(null)}
                      className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="flex-1 space-y-2">
                      <label className="block text-[11px] font-medium text-muted-foreground">
                        Recipient UPI ID ({upiModalTransfer.toName})
                      </label>
                      <input
                        type="text"
                        value={upiIdInput}
                        onChange={(e) => setUpiIdInput(e.target.value)}
                        placeholder="e.g. aarav@okaxis"
                        className="h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                      />
                      {isValidUpiId(upiIdInput) ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <a
                            href={buildUpiPaymentUri({
                              upiId: upiIdInput,
                              payeeName: upiModalTransfer.toName,
                              amountPaise: upiModalTransfer.amountPaise,
                              note: `splitsettl. ${activeGroup.name}`,
                            })}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-accent px-3 text-xs font-semibold text-accent-foreground hover:bg-accent-hover"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open UPI App
                          </a>
                          <span className="text-[11px] text-muted-foreground">
                            Confirm by clicking <strong>Mark Settled</strong>{" "}
                            after paying.
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Enter a valid UPI ID (name@bank) to generate a QR code.
                          splitsettl. never processes or holds money.
                        </p>
                      )}
                    </div>

                    {isValidUpiId(upiIdInput) && (
                      <div className="shrink-0 rounded-xl bg-white p-2.5">
                        <QRCodeSVG
                          value={buildUpiPaymentUri({
                            upiId: upiIdInput,
                            payeeName: upiModalTransfer.toName,
                            amountPaise: upiModalTransfer.amountPaise,
                            note: `splitsettl. ${activeGroup.name}`,
                          })}
                          size={108}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Settlement History */}
          <Card>
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-base">
                Completed Settlements ({activeGroup.settlements.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              {activeGroup.settlements.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No completed settlements recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {activeGroup.settlements.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MemberAvatar
                          name={memberNameMap.get(st.fromId) ?? "Member"}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {memberNameMap.get(st.fromId) ?? "Member"} paid{" "}
                            {memberNameMap.get(st.toId) ?? "Member"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {st.dateIso}
                            {st.note ? ` · ${st.note}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono font-semibold text-positive tabular-nums">
                          {formatInrFromPaise(st.amountPaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveSettlement(st)}
                          aria-label="Remove settlement record"
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-elevated hover:text-negative cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Record a Payment Manually */}
        <Card className="h-fit lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <HandCoins className="h-4 w-4 text-accent" />
              Record a Payment
            </CardTitle>
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settlement-from"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Who paid?
                  </label>
                  <select
                    id="settlement-from"
                    value={effectiveFromId}
                    onChange={(e) => setFromId(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
                  >
                    {activeGroup.members.map((m, idx) => (
                      <option key={m.id} value={m.id}>
                        {m.name.trim() || `Member ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="settlement-to"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Paid to whom?
                  </label>
                  <select
                    id="settlement-to"
                    value={effectiveToId}
                    onChange={(e) => setToId(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
                  >
                    {activeGroup.members
                      .filter((m) => m.id !== effectiveFromId)
                      .map((m, idx) => (
                        <option key={m.id} value={m.id}>
                          {m.name.trim() || `Member ${idx + 1}`}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="settlement-amount"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Amount (₹)
                </label>
                <div className="relative flex items-center">
                  <span className="pointer-events-none absolute left-3 font-mono text-sm text-muted-foreground">
                    ₹
                  </span>
                  <input
                    id="settlement-amount"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => {
                      if (isDecimalInput(e.target.value)) {
                        setAmountInput(e.target.value);
                      }
                    }}
                    className="h-11 w-full rounded-[10px] border border-border bg-background py-2 pl-8 pr-3 text-right font-mono text-base font-semibold tabular-nums focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="settlement-date"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Date
                  </label>
                  <input
                    id="settlement-date"
                    type="date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settlement-note"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Method / Note
                  </label>
                  <input
                    id="settlement-note"
                    type="text"
                    maxLength={40}
                    placeholder="UPI, Cash..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <Button type="submit" className="w-full" size="lg">
                <CheckCircle2 className="h-4 w-4" />
                Record Payment
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRemoveSettlement)}
        title="Remove settlement record?"
        description="Deleting this payment record will restore the previous group balances."
        confirmLabel="Remove Record"
        onConfirm={handleConfirmDeleteSettlement}
        onCancel={() => setConfirmRemoveSettlement(null)}
      />
    </div>
  );
}
