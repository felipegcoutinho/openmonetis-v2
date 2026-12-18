import { type Hook, type OpenAPIHono, z } from "@hono/zod-openapi";
import { type ApiTokenPermission, canApiTokenPerform } from "@openmonetis/domain/api-tokens";
import { fail } from "@openmonetis/shared/api";
import type { ApiVariables } from "../types/context";

export const ErrorResponseSchema = z.object({
  error: z.literal(true),
  message: z.string(),
  code: z.string().optional(),
});

export function errorResponse(description: string) {
  return {
    description,
    content: { "application/json": { schema: ErrorResponseSchema } },
  } as const;
}

const documentedMethods = ["get", "post", "put", "patch", "delete"] as const;

type OpenApiDocument = ReturnType<OpenAPIHono["getOpenAPIDocument"]>;

function resolveMinimumApiTokenPermission(method: string, path: string): ApiTokenPermission | null {
  if (canApiTokenPerform("read", method, path)) return "read";
  if (canApiTokenPerform("readWrite", method, path)) return "readWrite";
  return null;
}

export function documentApiTokenSecurity(document: OpenApiDocument): OpenApiDocument {
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of documentedMethods) {
      const operation = pathItem[method];
      const permission = resolveMinimumApiTokenPermission(method.toUpperCase(), path);
      if (!operation || !permission) continue;
      const acceptedSecurity = operation.security ?? document.security ?? [];
      operation.security = [...acceptedSecurity, { apiTokenBearer: [] }];
      operation["x-api-token-permission"] = permission;
    }
  }
  return document;
}

export const validationHook: Hook<unknown, { Variables: ApiVariables }, string, unknown> = (
  result,
  context,
) => {
  if (result.success) {
    return;
  }

  return context.json(fail("Revise os campos enviados.", "validation_error"), 400);
};

export const companionValidationHook: Hook<
  unknown,
  { Variables: ApiVariables },
  string,
  unknown
> = (result, context) => {
  if (result.success) return;
  return context.json({ error: "Revise os dados enviados" }, 400);
};
