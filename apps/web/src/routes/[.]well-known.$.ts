import { createFileRoute } from "@tanstack/react-router";
import { proxyApiRequest } from "@/lib/api-proxy";

/** Discovery documents of the MCP connections. Anything else under this address does not exist. */
const discoveryPaths = new Set([
  "oauth-protected-resource",
  "oauth-protected-resource/api/v1/mcp",
  "oauth-authorization-server",
  "oauth-authorization-server/api/auth",
]);

export const Route = createFileRoute("/.well-known/$")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        discoveryPaths.has(params._splat ?? "")
          ? proxyApiRequest(request, `/.well-known/${params._splat}`)
          : new Response("Not found", { status: 404 }),
    },
  },
});
