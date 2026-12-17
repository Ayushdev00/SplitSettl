import { NextResponse } from "next/server";
import { connection } from "next/server";
import { hasNeonAuth, hasNeonDatabase } from "@/lib/neon/config";

export async function GET() {
  await connection();
  return NextResponse.json({
    ok: true,
    neonDatabase: hasNeonDatabase(),
    neonAuth: hasNeonAuth(),
  });
}
