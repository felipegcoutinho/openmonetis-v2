import { apiTokenPrefix, canApiTokenPerform } from "@openmonetis/domain/api-tokens";
import { fail } from "@openmonetis/shared/api";
import { createMiddleware } from "hono/factory";
import type { ApiTokensService } from "../services/api-tokens.service";
import type { ApiVariables } from "../types/context";
import { extractBearerToken } from "../utils/bearer-token";
import { getSession } from "../utils/session";

export function createRequireAuth(service: Pick<ApiTokensService, "authenticate">) {
  return createMiddleware<{ Variables: ApiVariables }>(async (context, next) => {
    const bearerToken = extractBearerToken(context.req.header("Authorization"));

    if (bearerToken?.startsWith(apiTokenPrefix)) {
      const principal = await service.authenticate(bearerToken);
      if (!principal) {
        return context.json(fail("Invalid or expired API token", "unauthorized"), 401);
      }

      const { method, path } = context.req;
      if (!canApiTokenPerform(principal.permission, method, path)) {
        if (canApiTokenPerform("readWrite", method, path)) {
          return context.json(fail("API token is read-only", "api_token_read_only"), 403);
        }
        return context.json(
          fail("Operation not available to API tokens", "api_token_operation_not_allowed"),
          403,
        );
      }

      context.set("userId", principal.userId);
      context.set("usesApiToken", true);
      await next();
      return;
    }

    const session = await getSession(context.req.raw.headers);

    if (!session) {
      return context.json(fail("Authentication required", "unauthorized"), 401);
    }

    context.set("userId", session.user.id);
    await next();
  });
}
