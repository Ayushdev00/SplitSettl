/**
 * Server-side helpers to detect whether Neon Postgres and Neon Auth environment variables are configured.
 */

export function hasNeonDatabase(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && url.startsWith("postgres"));
}

export function hasNeonAuth(): boolean {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
  const secret = process.env.NEON_AUTH_COOKIE_SECRET?.trim();
  return Boolean(
    baseUrl &&
      baseUrl.startsWith("http") &&
      secret &&
      secret.length >= 32
  );
}
