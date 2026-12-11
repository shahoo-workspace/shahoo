import {
  classifyRequest,
  readTrafficConfig,
  TOO_MANY_REQUESTS_TEXT,
  TrafficBudget,
  trafficClientIp,
} from "../../src/lib/traffic-budget.ts";

interface BudgetEvent {
  url: URL;
  req?: Request & { ip?: string; method?: string };
}

const config = readTrafficConfig();
const budget = new TrafficBudget(config.budgets);
let lastLogAt = 0;

/**
 * Per-process request budget for public traffic (T16). Runs after (inside)
 * security-headers.ts, so a 429 still carries the security headers.
 */
export default async function trafficBudgetMiddleware(
  event: BudgetEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  if (!config.enabled || !event.req) return next();
  const trafficClass = classifyRequest(event.req.method ?? "GET", event.url.pathname);
  if (!trafficClass) return next();
  const ip = trafficClientIp({
    forwardedFor: event.req.headers.get("x-forwarded-for"),
    socketAddress: typeof event.req.ip === "string" ? event.req.ip : null,
  });
  if (!ip) return next();
  const retryAfter = budget.take(trafficClass, ip);
  if (retryAfter === 0) return next();
  const now = Date.now();
  if (now - lastLogAt > 60_000) {
    lastLogAt = now;
    console.warn(
      JSON.stringify({ event: "traffic_budget_exceeded", class: trafficClass, retryAfter }),
    );
  }
  return new Response(TOO_MANY_REQUESTS_TEXT, {
    status: 429,
    headers: {
      "Retry-After": String(retryAfter),
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
