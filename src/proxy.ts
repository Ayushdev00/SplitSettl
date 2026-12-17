import { type NextRequest, NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/neon/auth-server";

let cachedMiddleware:
  | ((req: NextRequest) => Promise<NextResponse<unknown>>)
  | null = null;

/**
 * Protects authenticated app pages (/dashboard, /groups, /settlements, etc.) so
 * unauthenticated visitors are redirected to /signup before dashboard content renders.
 */
export async function proxy(request: NextRequest) {
  const auth = getNeonAuth();
  if (!auth) {
    return NextResponse.next();
  }

  if (!cachedMiddleware) {
    cachedMiddleware = auth.middleware({
      loginUrl: "/signup",
      publicRoutes: [
        "/",
        "/login",
        "/signup",
        "/join",
        "/auth",
        "/api/health",
        "/api/groups/join",
      ],
    });
  }

  return cachedMiddleware(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
