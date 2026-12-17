import { createNeonAuth } from "@neon/auth/next/server";
import { hasNeonAuth } from "@/lib/neon/config";

type NeonAuthInstance = ReturnType<typeof createNeonAuth>;

let cachedAuth: NeonAuthInstance | null = null;

/**
 * Lazily creates the server-side Managed Better Auth client so builds without secrets never throw at import time.
 */
export function getNeonAuth(): NeonAuthInstance | null {
  if (!hasNeonAuth()) {
    return null;
  }
  if (!cachedAuth) {
    cachedAuth = createNeonAuth({
      baseUrl: process.env.NEON_AUTH_BASE_URL!,
      cookies: {
        secret: process.env.NEON_AUTH_COOKIE_SECRET!,
        sessionDataTtl: 300,
      },
    });
  }
  return cachedAuth;
}
