import { NextResponse } from "next/server";
import {
  parseNaturalExpenseLocal,
  type ParsedExpenseDraft,
} from "@/lib/expense-assistant";
import type { SplitMethod } from "@/lib/group-ledger";

interface GeminiStructuredResponse {
  title?: unknown;
  category?: unknown;
  totalRupees?: unknown;
  splitMethod?: unknown;
  payers?: unknown;
  participants?: unknown;
}

function isValidSplitMethod(v: unknown): v is SplitMethod {
  return v === "equal" || v === "exact" || v === "percentage" || v === "shares";
}

function validateGeminiPayload(
  raw: GeminiStructuredResponse,
  fallbackMember: string
): ParsedExpenseDraft | null {
  const totalRupees = Number(raw.totalRupees);
  if (!Number.isFinite(totalRupees) || totalRupees <= 0) {
    return null;
  }
  const totalPaise = Math.round(totalRupees * 100);
  const title =
    typeof raw.title === "string" && raw.title.trim()
      ? raw.title.trim().slice(0, 60)
      : "Shared Expense";
  const category =
    typeof raw.category === "string" && raw.category.trim()
      ? raw.category.trim().slice(0, 40)
      : "General";
  const splitMethod: SplitMethod = isValidSplitMethod(raw.splitMethod)
    ? raw.splitMethod
    : "equal";

  const payers = Array.isArray(raw.payers)
    ? raw.payers
        .map((p) => {
          const item = p as { name?: unknown; paidRupees?: unknown };
          const paid = Number(item?.paidRupees);
          if (
            typeof item?.name === "string" &&
            item.name.trim() &&
            Number.isFinite(paid) &&
            paid > 0
          ) {
            return {
              name: item.name.trim(),
              paidPaise: Math.round(paid * 100),
            };
          }
          return null;
        })
        .filter((x): x is { name: string; paidPaise: number } => x !== null)
    : [];

  const normalizedPayers =
    payers.length > 0 ? payers : [{ name: fallbackMember, paidPaise: totalPaise }];

  const participants = Array.isArray(raw.participants)
    ? raw.participants
        .map((p) => {
          const item = p as { name?: unknown; exactRupees?: unknown };
          if (typeof item?.name === "string" && item.name.trim()) {
            const exact = Number(item.exactRupees);
            return {
              name: item.name.trim(),
              ...(Number.isFinite(exact) && exact >= 0
                ? { exactPaise: Math.round(exact * 100) }
                : {}),
            };
          }
          return null;
        })
        .filter((x): x is { name: string; exactPaise?: number } => x !== null)
    : [];

  if (participants.length === 0) {
    return null;
  }

  return {
    title,
    category,
    totalPaise,
    payers: normalizedPayers,
    splitMethod,
    participants,
    confidenceNote:
      "Extracted by Gemini server-side integration. Please verify values before saving.",
    source: "gemini",
  };
}

/**
 * Server-side Smart Expense Assistant endpoint.
 * Uses GEMINI_API_KEY when configured; transparently falls back to local deterministic parsing otherwise.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      prompt?: unknown;
      memberNames?: unknown;
    };

    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt || prompt.length > 500) {
      return NextResponse.json(
        { error: "Please enter an expense description (1-500 characters)." },
        { status: 400 }
      );
    }

    const memberNames = Array.isArray(body.memberNames)
      ? body.memberNames
          .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
          .slice(0, 20)
      : ["You"];

    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      const localDraft = parseNaturalExpenseLocal(prompt, memberNames);
      return NextResponse.json({ draft: localDraft });
    }

    const systemInstruction = `Extract structured shared expense data from English or Hinglish text.
Group members available: ${memberNames.join(", ")}. If the speaker says "I", "me", or "maine", map to "${memberNames[0] ?? "You"}".
Return strict JSON matching this schema:
{
  "title": "short title",
  "category": "Food & Dining | Travel & Transport | Rent & Utilities | Groceries | Entertainment | General",
  "totalRupees": number,
  "splitMethod": "equal" | "exact",
  "payers": [{ "name": "string", "paidRupees": number }],
  "participants": [{ "name": "string", "exactRupees": number (include when splitMethod is exact) }]
}`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: `${systemInstruction}\n\nUser input: "${prompt}"` }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      const fallbackDraft = parseNaturalExpenseLocal(prompt, memberNames);
      return NextResponse.json({ draft: fallbackDraft });
    }

    const geminiData = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      const fallbackDraft = parseNaturalExpenseLocal(prompt, memberNames);
      return NextResponse.json({ draft: fallbackDraft });
    }

    const parsedJson = JSON.parse(rawText) as GeminiStructuredResponse;
    const validated = validateGeminiPayload(
      parsedJson,
      memberNames[0] ?? "You"
    );

    if (!validated) {
      const fallbackDraft = parseNaturalExpenseLocal(prompt, memberNames);
      return NextResponse.json({ draft: fallbackDraft });
    }

    return NextResponse.json({ draft: validated });
  } catch {
    return NextResponse.json(
      { error: "Unable to parse expense text right now." },
      { status: 500 }
    );
  }
}
