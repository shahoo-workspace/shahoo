type PoolErrorSource = {
  on(event: "error", listener: (error: Error) => void): unknown;
};

type ErrorLogger = Pick<Console, "error">;

/**
 * node-postgres emits `error` for failures on idle clients. Consume that event
 * so EventEmitter does not turn it into an unhandled process error. The pool
 * removes the broken client; later queries can acquire a replacement. Log only
 * stable diagnostic metadata, never the provider message or connection URL.
 */
export function attachIdlePgPoolErrorHandler(
  pool: PoolErrorSource,
  logger: ErrorLogger = console,
): void {
  pool.on("error", (error) => {
    const name =
      error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(error.name)
        ? error.name
        : "UnknownError";
    const rawCode = error && typeof error === "object" && "code" in error ? error.code : undefined;
    const code =
      typeof rawCode === "string" && /^[A-Za-z0-9_]{1,32}$/.test(rawCode) ? rawCode : undefined;
    logger.error("[db] idle PostgreSQL client error", { name, ...(code ? { code } : {}) });
  });
}
