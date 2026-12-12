import type { Pool, PoolClient } from "pg";

export const OIL_READ_LIMITS = {
  connectionTimeoutMillis: 5_000,
  statement_timeout: 5_000,
  query_timeout: 6_000,
  idle_in_transaction_session_timeout: 6_000,
} as const;
const TRANSACTION_DEADLINE_MS = 10_000;
const unavailable = () => new Error("The configured oil knowledge source is unavailable.");

/** Only a committed read may return to the pool. On any uncertainty destroy the
 * connection (PostgreSQL rolls back), rather than waiting on another query.
 * Server statement timeout cancels SQL; query_timeout covers a stalled transport;
 * the wall deadline also bounds callbacks and batches of individually fast SQL. */
export async function readOilTransaction<T>(
  pool: Pick<Pool, "connect">,
  read: (client: PoolClient) => Promise<T>,
): Promise<T> {
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch {
    throw unavailable();
  }
  let reusable = false;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let connectionFailed: () => void = () => {};
  try {
    const connectionError = new Promise<never>((_, reject) => {
      connectionFailed = () => {
        expired = true;
        reject(unavailable());
      };
      client.on("error", connectionFailed);
    });
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        reject(unavailable());
      }, TRANSACTION_DEADLINE_MS);
    });
    const work = (async () => {
      await client.query("BEGIN READ ONLY");
      // Session/URL options must not disable the SQL execution deadline.
      await client.query(`SET LOCAL statement_timeout = '${OIL_READ_LIMITS.statement_timeout}ms'`);
      const value = await read(client);
      if (expired) throw unavailable();
      await client.query("COMMIT");
      return value;
    })();
    const result = await Promise.race([work, deadline, connectionError]);
    reusable = true;
    return result;
  } catch {
    // Do not propagate database messages, connection details or partial results.
    throw unavailable();
  } finally {
    clearTimeout(timer);
    client.removeListener("error", connectionFailed);
    client.release(!reusable);
  }
}
