import { attachDatabasePool } from "@vercel/functions";
import { Pool, type PoolClient } from "pg";
import { hasNeonDatabase } from "@/lib/neon/config";

declare global {
  var __splitsettlPgPool: Pool | undefined;
}

function normalizeNeonConnectionString(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (url.searchParams.get("sslmode") === "require") {
      url.searchParams.set("sslmode", "verify-full");
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Returns a shared pg Pool configured for Neon Lakebase Postgres and Vercel Fluid compute.
 */
export function getNeonPool(): Pool | null {
  if (!hasNeonDatabase() || !process.env.DATABASE_URL) {
    return null;
  }

  if (!globalThis.__splitsettlPgPool) {
    const pool = new Pool({
      connectionString: normalizeNeonConnectionString(process.env.DATABASE_URL),
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });
    attachDatabasePool(pool);
    globalThis.__splitsettlPgPool = pool;
  }

  return globalThis.__splitsettlPgPool;
}

/**
 * Executes an atomic transaction against Neon Postgres and rolls back automatically on error.
 */
export async function withNeonTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getNeonPool();
  if (!pool) {
    throw new Error("Neon DATABASE_URL is not configured.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
