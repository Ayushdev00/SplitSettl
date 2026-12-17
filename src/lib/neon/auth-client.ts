"use client";

import { createAuthClient } from "@neon/auth/next";

/**
 * Browser-side Neon Auth (Managed Better Auth) client communicating via the same-origin /api/auth proxy.
 */
export const neonAuthClient = createAuthClient();
