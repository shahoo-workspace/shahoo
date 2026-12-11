import { CSP_NONCE_HEADER, newCspNonce, securityHeaders } from "../../src/lib/security-headers.ts";

interface HeaderEvent {
  url: URL;
  req?: Request;
}

/**
 * Adds the security headers to every response. A fresh CSP nonce is created
 * here and handed to the app on the request (CSP_NONCE_HEADER, overwriting any
 * client value) so the SSR bootstrap scripts carry the same nonce as the header,
 * whatever the response status (T07).
 */
export default async function securityHeaderMiddleware(
  event: HeaderEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  let nonce: string | undefined;
  try {
    nonce = newCspNonce();
    event.req?.headers.set(CSP_NONCE_HEADER, nonce);
    if (event.req?.headers.get(CSP_NONCE_HEADER) !== nonce) nonce = undefined;
  } catch {
    nonce = undefined;
  }
  const result = await next();
  if (!(result instanceof Response)) return result;
  const headers = new Headers(result.headers);
  for (const [key, value] of Object.entries(
    securityHeaders(event.url.protocol === "https:", process.env, nonce),
  )) {
    if (key === "Content-Security-Policy" || !headers.has(key)) headers.set(key, value);
  }
  return new Response(result.body, {
    status: result.status,
    statusText: result.statusText,
    headers,
  });
}
