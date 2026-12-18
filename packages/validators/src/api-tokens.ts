import { z } from "@hono/zod-openapi";
import {
  apiTokenLifetimesInDays,
  apiTokenNameMaximumLength,
  apiTokenPermissions,
  defaultApiTokenLifetimeInDays,
  defaultApiTokenPermission,
} from "@openmonetis/domain/api-tokens";

export const ApiTokenPermissionSchema = z.enum(apiTokenPermissions).openapi("ApiTokenPermission");
export const ApiTokenLifetimeInDaysSchema = z
  .literal(apiTokenLifetimesInDays)
  .openapi("ApiTokenLifetimeInDays", { type: "integer" });

export const CreateApiTokenInputSchema = z
  .object({
    name: z.string().trim().min(1).max(apiTokenNameMaximumLength),
    permission: ApiTokenPermissionSchema.default(defaultApiTokenPermission),
    lifetimeInDays: ApiTokenLifetimeInDaysSchema.default(defaultApiTokenLifetimeInDays),
  })
  .strict()
  .openapi("CreateApiTokenInput");

export const ApiTokenParamsSchema = z
  .object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) })
  .openapi("ApiTokenParams");

export const ApiTokenOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    permission: ApiTokenPermissionSchema,
    lifetimeInDays: ApiTokenLifetimeInDaysSchema,
    tokenPrefix: z.string(),
    lastUsedAt: z.iso.datetime().nullable(),
    expiresAt: z.iso.datetime(),
    expiresSoon: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("ApiToken");

export const CreatedApiTokenOutputSchema = ApiTokenOutputSchema.extend({
  token: z.string(),
}).openapi("CreatedApiToken");

export type CreateApiTokenInput = z.infer<typeof CreateApiTokenInputSchema>;
export type ApiTokenOutput = z.infer<typeof ApiTokenOutputSchema>;
export type CreatedApiTokenOutput = z.infer<typeof CreatedApiTokenOutputSchema>;
