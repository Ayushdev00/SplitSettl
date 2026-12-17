import { NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/neon/auth-server";
import { hasNeonDatabase } from "@/lib/neon/config";
import {
  loadUserWorkspace,
  syncUserWorkspace,
  type AuthenticatedNeonUser,
  type WorkspaceSyncMutation,
} from "@/lib/neon/workspace-repo";

async function requireAuthenticatedUser(): Promise<AuthenticatedNeonUser | null> {
  const auth = getNeonAuth();
  if (!auth) return null;
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id || !user?.email) {
    return null;
  }
  return {
    id: user.id,
    name: user.name || user.email.split("@")[0] || "User",
    email: user.email,
  };
}

export async function GET(request: Request) {
  if (!hasNeonDatabase()) {
    return NextResponse.json(
      { error: "Neon Postgres is not configured." },
      { status: 503 }
    );
  }

  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const starterMode =
    searchParams.get("starter") === "clean" ? "clean" : "sample";

  try {
    const workspace = await loadUserWorkspace(user, { starterMode });
    return NextResponse.json(workspace);
  } catch (error) {
    console.error("GET /api/workspace failed:", error);
    return NextResponse.json(
      { error: "Failed to load cloud workspace." },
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

  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: WorkspaceSyncMutation;
  try {
    body = (await request.json()) as WorkspaceSyncMutation;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    const workspace = await syncUserWorkspace(user, body);
    return NextResponse.json(workspace);
  } catch (error) {
    console.error("POST /api/workspace failed:", error);
    return NextResponse.json(
      { error: "Failed to sync changes to Neon Postgres." },
      { status: 500 }
    );
  }
}
