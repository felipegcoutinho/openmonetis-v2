import { apiTokenPrefix } from "@openmonetis/domain/api-tokens";
import { fail } from "@openmonetis/shared/api";
import { createMiddleware } from "hono/factory";
import type { ApiTokensService } from "../services/api-tokens.service";
import type { ApiVariables } from "../types/context";
import { extractBearerToken } from "../utils/bearer-token";

/**
 * Accepts only API tokens. A browser session is never enough, so a web page cannot reach the tools
 * with the person's cookies, and an unknown `Origin` is refused as the MCP specification requires.
 */
export function createRequireMcpToken(
  service: Pick<ApiTokensService, "authenticate">,
  allowedOrigins: readonly string[],
) {
  return createMiddleware<{ Variables: ApiVariables }>(async (context, next) => {
    const origin = context.req.header("Origin");
    if (origin && !allowedOrigins.includes(origin)) {
      return context.json(fail("Origin not allowed", "origin_not_allowed"), 403);
    }

    const token = extractBearerToken(context.req.header("Authorization"));
    const principal = token?.startsWith(apiTokenPrefix) ? await service.authenticate(token) : null;
    if (!principal) {
      context.header("WWW-Authenticate", "Bearer");
      return context.json(fail("Invalid or expired API token", "unauthorized"), 401);
    }

    context.set("userId", principal.userId);
    context.set("usesApiToken", true);
    context.set("apiTokenPermission", principal.permission);
    await next();
  });
}
