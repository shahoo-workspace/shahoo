import { isIP } from "node:net";
import { ipNetworkKey } from "./ip-network.ts";
import { resolveClientIp } from "./login-throttle.ts";

/**
 * Per-process request budget for anonymous public traffic (T16).
 *
 * Token buckets per client IP and per network (IPv4 /24, IPv6 /64), one set for
 * each traffic class. It slows a single scraper or a small flood down before it
 * reaches the database; it is not DDoS protection. A volumetric attack has to be
 * stopped upstream (CDN/WAF or the host's network filter), see the runbook.
 *
 * Not counted: payment callbacks (the gateway's own servers), health probes,
 * build assets, and peers on loopback/private addresses (Caddy health checks,
 * the worker, a misconfigured proxy - never one shared bucket for every user).
 * Without a usable client address nothing is limited.
 */

export type TrafficClass = "search" | "api" | "media" | "page";

export interface Budget {
  /** Bucket size: requests allowed back to back. */
  burst: number;
  /** Refill rate in requests per minute. */
  perMinute: number;
}

export const DEFAULT_BUDGETS: Record<TrafficClass, Budget> = {
  search: { burst: 20, perMinute: 30 },
  api: { burst: 120, perMinute: 300 },
  media: { burst: 300, perMinute: 900 },
  page: { burst: 60, perMinute: 120 },
};
/** A network shares this many times the per-IP budget (office/mobile carrier NAT). */
export const NETWORK_MULTIPLIER = 8;
export const MAX_TRACKED_KEYS = 50_000;

const EXEMPT_PREFIXES = ["/api/payment/", "/api/health", "/assets/", "/_build/", "/favicon"];

export function classifyRequest(method: string, pathname: string): TrafficClass | null {
  if (method === "OPTIONS" || method === "HEAD") return null;
  if (EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml" || pathname === "/og.jpg")
    return null;
  if (pathname === "/oil-guide/search" || pathname.startsWith("/oil-guide/search/"))
    return "search";
  if (pathname.startsWith("/media/")) return "media";
  if (pathname.startsWith("/_serverFn/") || pathname.startsWith("/api/")) return "api";
  return "page";
}

/** Loopback, private, link-local and CGNAT peers are infrastructure, not visitors. */
export function isInternalAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (family === 6) {
    const value = ip.toLowerCase();
    return value === "::1" || value === "::" || /^f[cd]/.test(value) || /^fe[89ab]/.test(value);
  }
  return false;
}

/** SHAHOO_RATE_LIMIT=off disables; SHAHOO_RATE_LIMIT_SCALE (0.25..20, default 1) scales every budget. */
export function readTrafficConfig(env: NodeJS.ProcessEnv = process.env) {
  const enabled = (env.SHAHOO_RATE_LIMIT ?? "").trim().toLowerCase() !== "off";
  const raw = (env.SHAHOO_RATE_LIMIT_SCALE ?? "").trim();
  const parsed = /^\d{1,2}(?:\.\d{1,2})?$/.test(raw) ? Number(raw) : 1;
  const scale = parsed >= 0.25 && parsed <= 20 ? parsed : 1;
  const budgets = Object.fromEntries(
    Object.entries(DEFAULT_BUDGETS).map(([key, budget]) => [
      key,
      {
        burst: Math.max(1, Math.round(budget.burst * scale)),
        perMinute: Math.max(1, Math.round(budget.perMinute * scale)),
      },
    ]),
  ) as Record<TrafficClass, Budget>;
  return { enabled, budgets };
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export class TrafficBudget {
  private readonly buckets = new Map<string, Bucket>();
  private readonly budgets: Record<TrafficClass, Budget>;
  private readonly maxKeys: number;

  constructor(budgets: Record<TrafficClass, Budget> = DEFAULT_BUDGETS, maxKeys = MAX_TRACKED_KEYS) {
    this.budgets = budgets;
    this.maxKeys = maxKeys;
  }

  get size() {
    return this.buckets.size;
  }

  /** Returns 0 when allowed, otherwise the seconds until one request fits. */
  take(trafficClass: TrafficClass, ip: string, now = Date.now()): number {
    const budget = this.budgets[trafficClass];
    const network = {
      burst: budget.burst * NETWORK_MULTIPLIER,
      perMinute: budget.perMinute * NETWORK_MULTIPLIER,
    };
    const ipKey = `${trafficClass}|ip|${ip}`;
    const netKey = `${trafficClass}|net|${ipNetworkKey(ip)}`;
    const ipWait = this.peek(ipKey, budget, now);
    const netWait = this.peek(netKey, network, now);
    if (ipWait > 0 || netWait > 0) return Math.max(1, Math.ceil(Math.max(ipWait, netWait) / 1000));
    this.spend(ipKey);
    this.spend(netKey);
    return 0;
  }

  private peek(key: string, budget: Budget, now: number): number {
    const ratePerMs = budget.perMinute / 60_000;
    const current = this.buckets.get(key);
    const elapsed = current ? Math.max(0, now - current.updatedAt) : 0;
    const tokens = current
      ? Math.min(budget.burst, current.tokens + elapsed * ratePerMs)
      : budget.burst;
    if (current)
      this.buckets.delete(key); // re-insert keeps Map order = least recently used first
    else this.evict();
    this.buckets.set(key, { tokens, updatedAt: now });
    return tokens >= 1 ? 0 : (1 - tokens) / ratePerMs;
  }

  private spend(key: string) {
    const bucket = this.buckets.get(key);
    if (bucket) bucket.tokens -= 1;
  }

  private evict() {
    while (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next().value;
      if (oldest === undefined) return;
      this.buckets.delete(oldest);
    }
  }
}

export function trafficClientIp(
  input: { forwardedFor: string | null; socketAddress: string | null },
  env: NodeJS.ProcessEnv = process.env,
) {
  const ip = resolveClientIp({ trustProxy: env.SHAHOO_TRUST_PROXY === "1", ...input });
  return ip && !isInternalAddress(ip) ? ip : null;
}

export const TOO_MANY_REQUESTS_TEXT =
  "درخواست‌ها بیش از حد زیاد است. لطفاً کمی بعد دوباره تلاش کنید.";
