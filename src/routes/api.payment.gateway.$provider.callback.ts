import { createFileRoute } from "@tanstack/react-router";
import { openDb } from "@/server/auth/db";
import { handleGatewayCallback } from "@/server/payments/gateway-lifecycle";

/** Browser return URL for Zarinpal / Zibal / sandbox: /api/payment/gateway/<key>/callback */
export const Route = createFileRoute("/api/payment/gateway/$provider/callback")({
  server: {
    handlers: {
      GET: ({ request, params }) => handleGatewayCallback(request, params.provider, openDb),
      POST: ({ request, params }) => handleGatewayCallback(request, params.provider, openDb),
    },
  },
});
