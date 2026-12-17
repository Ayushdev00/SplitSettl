import { NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/neon/auth-server";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function handle(
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  request: Request,
  context: RouteContext
) {
  const auth = getNeonAuth();
  if (!auth) {
    return NextResponse.json(
      { error: "Neon Auth is not configured on this server." },
      { status: 503 }
    );
  }
  const handlers = auth.handler();
  return handlers[method](request, context);
}

export async function GET(request: Request, context: RouteContext) {
  return handle("GET", request, context);
}

export async function POST(request: Request, context: RouteContext) {
  return handle("POST", request, context);
}

export async function PUT(request: Request, context: RouteContext) {
  return handle("PUT", request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  return handle("DELETE", request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  return handle("PATCH", request, context);
}
