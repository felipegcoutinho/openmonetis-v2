import { apiTokenPrefix } from "@openmonetis/domain/api-tokens";
import { mcpAccessTokenPrefix, mcpReadScope } from "@openmonetis/domain/mcp-connections";
import { fail } from "@openmonetis/shared/api";
import { createMiddleware } from "hono/factory";
import type { ApiTokensService } from "../services/api-tokens.service";
import type { McpConnectionsService } from "../services/mcp-connections.service";
import type { ApiVariables } from "../types/context";
import { extractBearerToken } from "../utils/bearer-token";

/**
 * Accepts API tokens and the access tokens of OAuth connections. A browser session is never enough,
 * so a web page cannot reach the tools with the person's cookies, and an unknown `Origin` is refused
 * as the MCP specification requires.
 */
export function createRequireMcpToken(options: {
  apiTokens: Pick<ApiTokensService, "authenticate">;
  connections: Pick<McpConnectionsService, "authenticate">;
  allowedOrigins: readonly string[];
  resourceMetadataUrl: string;
}) {
  const challenge = `Bearer resource_metadata="${options.resourceMetadataUrl}", scope="${mcpReadScope}"`;

  async function authenticate(token: string) {
    if (token.startsWith(apiTokenPrefix)) return options.apiTokens.authenticate(token);
    if (token.startsWith(mcpAccessTokenPrefix)) return options.connections.authenticate(token);
    return null;
  }

  return createMiddleware<{ Variables: ApiVariables }>(async (context, next) => {
    const origin = context.req.header("Origin");
    if (origin && !options.allowedOrigins.includes(origin)) {
      return context.json(fail("Origin not allowed", "origin_not_allowed"), 403);
    }

    const authorization = context.req.header("Authorization");
    const token = extractBearerToken(authorization);
    const principal = token ? await authenticate(token) : null;
    if (!principal) {
      // The address of the metadata is how OAuth clients find where to ask for access.
      context.header(
        "WWW-Authenticate",
        authorization ? `${challenge}, error="invalid_token"` : challenge,
      );
      return context.json(fail("Invalid or expired API token", "unauthorized"), 401);
    }

    context.set("userId", principal.userId);
    context.set("usesApiToken", true);
    context.set("apiTokenPermission", principal.permission);
    await next();
  });
}
