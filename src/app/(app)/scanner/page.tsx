"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  ScanLine,
  Trash2,
  Upload,
} from "lucide-react";
import Tesseract from "tesseract.js";
import type { GroupExpense } from "@/lib/group-ledger";
import { appendActivityLog } from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import {
  allocateItemizedReceipt,
  parseReceiptText,
  type ReceiptLineItem,
} from "@/lib/receipt-parser";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"];

const SAMPLE_RECEIPT_TEXT = `MEGHANA FOODS KORAMANGALA
2026-12-07
Paneer Biryani 340.00
Chicken Boneless Biryani 420.00
Butter Naan x3 180.00
Masala Papad 90.00
Fresh Lime Soda x2 160.00
CGST 2.5% 29.75
SGST 2.5% 29.75
Discount -50.00
Grand Total 1199.50`;

/**
 * Dedicated Receipt Scanner with drag-and-drop image upload, live preview,
 * Tesseract.js OCR extraction, editable line items, and proportional tax/discount allocation.
 */
export default function ReceiptScannerPage() {
  const router = useRouter();
  const { groups, updateGroups } = useLocalGroups();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [selectedGroupId, setSelectedGroupId] = React.useState(
    groups[0]?.id ?? ""
  );
  const activeGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0];

  const [scanning, setScanning] = React.useState(false);
  const [progressPct, setProgressPct] = React.useState(0);
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [rawText, setRawText] = React.useState("");
  const [isDragging, setIsDragging] = React.useState(false);

  const [merchant, setMerchant] = React.useState("Restaurant Bill");
  const [dateIso, setDateIso] = React.useState(todayIso);
  const [taxInput, setTaxInput] = React.useState("0");
  const [discountInput, setDiscountInput] = React.useState("0");
  const [payerId, setPayerId] = React.useState("");
  const [items, setItems] = React.useState<ReceiptLineItem[]>([]);

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const effectivePayerId =
    activeGroup?.members.some((m) => m.id === payerId)
      ? payerId
      : activeGroup?.members[0]?.id ?? "";

  const populateFromText = (text: string) => {
    if (!activeGroup) return;
    const parsed = parseReceiptText(text);
    const allIds = activeGroup.members.map((m) => m.id);
    setMerchant(parsed.merchant);
    setDateIso(parsed.dateIso);
    setTaxInput((parsed.taxPaise / 100).toString());
    setDiscountInput((parsed.discountPaise / 100).toString());
    setItems(
      parsed.items.map((it) => ({
        id: `item-${crypto.randomUUID()}`,
        name: it.name,
        pricePaise: it.pricePaise,
        assignedMemberIds: [...allIds],
      }))
    );
  };

  const processFile = async (file: File) => {
    setScanError(null);

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setScanError("Please upload a valid PNG, JPG, or WEBP receipt image.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setScanError("Receipt image must be smaller than 8 MB.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    setScanning(true);
    setProgressPct(0);

    try {
      const result = await Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setProgressPct(Math.round(m.progress * 100));
          }
        },
      });
      const text = result.data.text ?? "";
      setRawText(text);
      populateFromText(text);
      showToast("Receipt text extracted — review items before saving");
    } catch {
      setScanError(
        "Could not run OCR on this image. You can still enter items manually below."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleLoadSampleBill = () => {
    setScanError(null);
    setRawText(SAMPLE_RECEIPT_TEXT);
    populateFromText(SAMPLE_RECEIPT_TEXT);
    showToast("Loaded sample bill items");
  };

  const handleAddEmptyItem = () => {
    if (!activeGroup) return;
    setItems((prev) => [
      ...prev,
      {
        id: `item-${crypto.randomUUID()}`,
        name: "New Item",
        pricePaise: 10000,
        assignedMemberIds: activeGroup.members.map((m) => m.id),
      },
    ]);
  };

  const taxPaise = Math.round((Number.parseFloat(taxInput) || 0) * 100);
  const discountPaise = Math.round(
    (Number.parseFloat(discountInput) || 0) * 100
  );

  const allocation = React.useMemo(() => {
    if (!activeGroup) return null;
    return allocateItemizedReceipt(
      items,
      Math.max(0, taxPaise),
      Math.max(0, discountPaise),
      activeGroup.members.map((m) => m.id)
    );
  }, [activeGroup, items, taxPaise, discountPaise]);

  const handleSaveToGroup = () => {
    if (!activeGroup || !allocation || !allocation.valid || !effectivePayerId) {
      return;
    }

    const splits = activeGroup.members
      .map((m) => ({
        memberId: m.id,
        owedPaise: allocation.owedByMember[m.id] ?? 0,
      }))
      .filter((s) => s.owedPaise > 0);

    const newExpense: GroupExpense = {
      id: `exp-ocr-${crypto.randomUUID()}`,
      title: merchant.trim() || "Scanned Receipt",
      category: "Food & Dining",
      totalPaise: allocation.grandTotalPaise,
      dateIso,
      splitMethod: "exact",
      payers: [
        {
          memberId: effectivePayerId,
          paidPaise: allocation.grandTotalPaise,
        },
      ],
      splits,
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
      summary: `Added itemized bill "${newExpense.title}" via Receipt Scanner`,
      amountPaise: allocation.grandTotalPaise,
    });
    showToast(`Saved "${newExpense.title}" to ${activeGroup.name}`);
    router.push(`/groups?group=${activeGroup.id}`);
  };

  if (!activeGroup || !allocation) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Receipt Scanner &amp; Itemizer
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Drop a bill photo to extract line items locally, assign items to
            members, and confirm proportional taxes &amp; discounts.
          </p>
        </div>

        <select
          value={activeGroup.id}
          onChange={(e) => setSelectedGroupId(e.target.value)}
          aria-label="Target group for receipt"
          className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground focus:border-accent focus:outline-none"
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.members.length} members)
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Drag-and-Drop Upload + Image Preview */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <ScanLine className="h-4 w-4 text-accent" />
                Upload &amp; OCR
              </CardTitle>
              <Badge variant="default">Client OCR</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) processFile(f);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-center transition-colors",
                isDragging
                  ? "border-accent bg-accent-muted"
                  : "border-border-strong bg-background hover:border-accent/60"
              )}
            >
              <Upload className="h-6 w-6 text-accent" />
              <span className="text-sm font-medium text-foreground">
                Drop receipt photo or click to browse
              </span>
              <span className="text-xs text-muted-foreground">
                PNG, JPG, WEBP up to 8 MB
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) processFile(f);
                }}
                className="sr-only"
              />
            </label>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLoadSampleBill}
              className="w-full"
            >
              <FileText className="h-4 w-4 text-accent" />
              Try Sample Restaurant Bill
            </Button>

            {previewUrl && (
              <div className="overflow-hidden rounded-xl border border-border bg-background p-2">
                <p className="mb-1.5 px-1 text-[11px] font-medium text-muted-foreground">
                  Uploaded Image Preview
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Uploaded receipt preview"
                  className="max-h-64 w-full rounded-lg object-contain"
                />
              </div>
            )}

            {scanning && (
              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    Extracting receipt items...
                  </span>
                  <span className="font-mono tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className="h-full bg-accent transition-[width]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {scanError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{scanError}</span>
              </div>
            )}

            {rawText && (
              <details className="rounded-xl border border-border bg-background p-3 text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                  View raw extracted text
                </summary>
                <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
                  {rawText}
                </pre>
              </details>
            )}
          </CardContent>
        </Card>

        {/* Right: Editable Extracted Values & Confirmation */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Review &amp; Confirm Split
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  OCR values are editable drafts until you confirm below.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddEmptyItem}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Merchant / Title
                </label>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Tax / GST (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-right font-mono text-sm tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-right font-mono text-sm tabular-nums focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {items.length === 0 ? (
              <EmptyState
                icon={ScanLine}
                title="No line items extracted yet"
                description="Upload a receipt photo, load the sample bill, or add line items manually."
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddEmptyItem}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Manual Item
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-border rounded-2xl border border-border bg-background">
                {items.map((item) => (
                  <div key={item.id} className="space-y-2.5 p-3.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id
                                ? { ...it, name: e.target.value }
                                : it
                            )
                          )
                        }
                        aria-label="Item name"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm focus:border-accent focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">₹</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.pricePaise / 100}
                          onChange={(e) => {
                            const paise = Math.max(
                              0,
                              Math.round(
                                (Number.parseFloat(e.target.value) || 0) * 100
                              )
                            );
                            setItems((prev) =>
                              prev.map((it) =>
                                it.id === item.id
                                  ? { ...it, pricePaise: paise }
                                  : it
                              )
                            );
                          }}
                          aria-label="Item price"
                          className="h-8 w-24 rounded-lg border border-border bg-surface px-2 text-right font-mono text-xs tabular-nums focus:border-accent focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.filter((it) => it.id !== item.id)
                          )
                        }
                        aria-label={`Remove ${item.name}`}
                        className="rounded-lg p-1.5 text-muted-foreground hover:text-negative cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] text-muted-foreground">
                        Shared by:
                      </span>
                      {activeGroup.members.map((m) => {
                        const assigned = item.assignedMemberIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.map((it) => {
                                  if (it.id !== item.id) return it;
                                  const exists =
                                    it.assignedMemberIds.includes(m.id);
                                  return {
                                    ...it,
                                    assignedMemberIds: exists
                                      ? it.assignedMemberIds.filter(
                                          (id) => id !== m.id
                                        )
                                      : [...it.assignedMemberIds, m.id],
                                  };
                                })
                              )
                            }
                            className={cn(
                              "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                              assigned
                                ? "border-accent bg-accent-muted text-foreground"
                                : "border-border bg-surface text-muted-foreground"
                            )}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-background p-4 sm:grid-cols-2">
              <div>
                <span className="mb-2 block text-xs font-medium text-muted-foreground">
                  Paid by
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeGroup.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayerId(m.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                        m.id === effectivePayerId
                          ? "border-accent bg-accent-muted text-foreground"
                          : "border-border bg-surface text-muted-foreground"
                      )}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <p className="mt-3 font-mono text-base font-semibold text-foreground tabular-nums">
                  Grand Total: {formatInrFromPaise(allocation.grandTotalPaise)}
                </p>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">
                  Confirmed Member Shares
                </span>
                {activeGroup.members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-foreground">{m.name}</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {formatInrFromPaise(allocation.owedByMember[m.id] ?? 0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {!allocation.valid && items.length > 0 && allocation.validationMessage && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{allocation.validationMessage}</span>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={!allocation.valid}
                onClick={handleSaveToGroup}
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm &amp; Save to {activeGroup.name}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
