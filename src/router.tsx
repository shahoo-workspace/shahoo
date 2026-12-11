import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createRouter } from "@tanstack/react-router";
import { AppErrorComponent, AppNotFoundComponent } from "@/lib/error-component";
import { CSP_NONCE_HEADER } from "@/lib/security-headers";
import { routeTree } from "./routeTree.gen";

/** Server: the nonce the security middleware put on this request (T07). Client: none. */
const requestNonce = createIsomorphicFn()
  .server((): string | undefined => {
    try {
      const value = getRequest()?.headers.get(CSP_NONCE_HEADER) ?? "";
      return /^[A-Za-z0-9+/]{22}==$/.test(value) ? value : undefined;
    } catch {
      return undefined;
    }
  })
  .client((): string | undefined => undefined);

export function getRouter() {
  const nonce = requestNonce();
  return createRouter({
    routeTree,
    defaultErrorComponent: AppErrorComponent,
    defaultNotFoundComponent: AppNotFoundComponent,
    ...(nonce ? { ssr: { nonce } } : {}),
  });
}
