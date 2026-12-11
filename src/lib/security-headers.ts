import { devCspAllowed } from "../server/env/runtime.ts";

/** Extra image hosts from SHAHOO_CSP_IMG_HOSTS (comma/space separated hostnames, https only). */
export function cspImageHosts(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.SHAHOO_CSP_IMG_HOSTS ?? "")
    .split(/[\s,]+/)
    .map((host) => host.trim().toLowerCase())
    .filter((host) =>
      /^(\*\.)?[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
        host,
      ),
    )
    .map((host) => `https://${host}`);
}

/** Request header the security middleware uses to hand the nonce to SSR. */
export const CSP_NONCE_HEADER = "x-shahoo-csp-nonce";

/** A per-request nonce for inline scripts: 128 random bits, base64. */
export function newCspNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Content-Security-Policy (T07). Inline scripts run only with the per-request
 * nonce that the router passes to the SSR bootstrap; responses rendered without
 * one (API, errors, assets) get no inline script at all. Images come from this
 * origin (uploads and S3 are served through /media) plus SHAHOO_CSP_IMG_HOSTS.
 * The relaxed dev CSP (Vite HMR) is opt-in via ALLOW_DEV_CSP=1 and impossible
 * when NODE_ENV=production.
 */
export function contentSecurityPolicy(
  env: NodeJS.ProcessEnv = process.env,
  nonce?: string,
): string {
  const relaxed = devCspAllowed(env);
  const script = relaxed
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : `script-src 'self'${nonce ? ` 'nonce-${nonce}'` : ""}`;
  const connect = relaxed ? "connect-src 'self' ws: wss:" : "connect-src 'self'";
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    ["img-src 'self' data: blob:", ...cspImageHosts(env)].join(" "),
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    script,
    connect,
  ].join("; ");
}

/**
 * HSTS matches the owner decision (one year, no includeSubDomains/preload until
 * every subdomain is confirmed on HTTPS) and the Caddy/IIS templates (T23).
 */
export function securityHeaders(
  https: boolean,
  env: NodeJS.ProcessEnv = process.env,
  nonce?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Content-Security-Policy": contentSecurityPolicy(env, nonce),
  };
  if (https) headers["Strict-Transport-Security"] = "max-age=31536000";
  return headers;
}
