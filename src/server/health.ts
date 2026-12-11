/** Per-process readiness admission; this is not an edge/distributed rate limiter. */
export const READINESS_WAIT_MS = 2_000;
export const READINESS_FAILURE_BACKOFF_MS = 250;

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, no-cache, must-revalidate",
    },
  });
}

/** A timed-out probe keeps its slot until the actual operation settles.
 * Resolving an HTTP deadline must never create an unbounded orphan-query queue.
 * Successful results are not cached; the next completed-probe caller checks again.
 */
export function createHealthHandler(probe: () => Promise<unknown>) {
  let active: { result: Promise<boolean>; timedOut: boolean } | null = null;
  let retryAt = 0;

  function unavailable() {
    retryAt = Date.now() + READINESS_FAILURE_BACKOFF_MS;
    // Never pass the error, connection string, driver message or stack to a logger.
    console.warn("[Healthcheck] Database probe unavailable.");
  }

  function ready(): Promise<boolean> {
    if (active) return active.result;
    if (Date.now() < retryAt) return Promise.resolve(false);
    let resolve!: (ok: boolean) => void;
    const state = {
      result: new Promise<boolean>((done) => {
        resolve = done;
      }),
      timedOut: false,
    };
    active = state;
    const deadline = Date.now() + READINESS_WAIT_MS;
    const timer = setTimeout(() => {
      state.timedOut = true;
      unavailable();
      resolve(false);
      // Keep active: the DB operation has not been cancelled by this timer.
    }, READINESS_WAIT_MS);
    function finish(ok: boolean) {
      clearTimeout(timer);
      if (active === state) active = null;
      if (state.timedOut) return; // A late success is not a new healthy observation.
      // A busy event loop can deliver query settlement before an overdue timer.
      if (Date.now() >= deadline) {
        unavailable();
        resolve(false);
        return;
      }
      if (!ok) unavailable();
      resolve(ok);
    }
    // Handles synchronous throws and late promise rejections without logging payloads.
    void Promise.resolve()
      .then(probe)
      .then(
        () => finish(true),
        () => finish(false),
      );
    return state.result;
  }

  return async ({ request }: { request: Request }): Promise<Response> => {
    if (new URL(request.url).searchParams.get("type") === "live") {
      return response(200, {
        status: "ok",
        check: "liveness",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    }
    if (await ready()) {
      return response(200, {
        status: "ok",
        check: "readiness",
        db: "connected",
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    }
    return response(503, {
      status: "degraded",
      check: "readiness",
      error: "database_unavailable",
      timestamp: new Date().toISOString(),
    });
  };
}
