import { createFileRoute } from "@tanstack/react-router";
import { handleTorobProductFeed } from "@/server/seo/torob-feed";

export const Route = createFileRoute("/api/torob/products")({
  server: { handlers: { GET: handleTorobProductFeed } },
});
