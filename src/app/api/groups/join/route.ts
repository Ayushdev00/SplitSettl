import { NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/neon/auth-server";
import { hasNeonDatabase } from "@/lib/neon/config";
import {
  joinGroupByShareCode,
  previewGroupByShareCode,
} from "@/lib/neon/workspace-repo";

export async function GET(request: Request) {
  if (!hasNeonDatabase()) {
    return NextResponse.json(
      { error: "Neon Postgres is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code") ?? "";

  const auth = getNeonAuth();
  const sessionRes = auth ? await auth.getSession() : { data: null };
  const userId = sessionRes.data?.user?.id ?? null;

  try {
    const preview = await previewGroupByShareCode(code, userId);
    if (!preview) {
      return NextResponse.json(
        { error: "Invite link not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(preview);
  } catch (error) {
    console.error("GET /api/groups/join failed:", error);
    return NextResponse.json(
      { error: "Unable to inspect group invite." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!hasNeonDatabase()) {
    return NextResponse.json(
      { error: "Neon Postgres is not configured." },
      { status: 503 }
    );
  }

  const auth = getNeonAuth();
  if (!auth) {
    return NextResponse.json(
      { error: "Neon Auth is not configured." },
      { status: 503 }
    );
  }

  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id || !user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { code?: string };
  try {
    body = (await request.json()) as { code?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  try {
    const result = await joinGroupByShareCode(
      {
        id: user.id,
        name: user.name || user.email.split("@")[0] || "Friend",
        email: user.email,
      },
      body.code ?? ""
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/groups/join failed:", error);
    return NextResponse.json(
      { error: "Failed to join shared group." },
      { status: 500 }
    );
  }
}
